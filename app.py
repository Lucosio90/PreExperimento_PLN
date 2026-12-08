import io
import os
import time
from contextlib import asynccontextmanager
from datetime import datetime

from fastapi import (
    FastAPI,
    File,
    Form,
    HTTPException,
    Request,
    UploadFile,
    WebSocket,
    WebSocketDisconnect,
)
from fastapi.concurrency import run_in_threadpool
from fastapi.responses import FileResponse, HTMLResponse, StreamingResponse
from fastapi.staticfiles import StaticFiles
from fastapi.templating import Jinja2Templates
from openpyxl import Workbook
from openpyxl.styles import Alignment, Border, Font, PatternFill, Side
from pydantic import BaseModel, Field

from database import (
    ESTADOS_ATENCION,
    TIPOS_ENTIDAD,
    actualizar_estado_alerta,
    crear_organizacion_y_seguridad,
    guardar_alerta,
    iniciar_sesion,
    init_db,
    listar_alertas_por_organizacion,
    obtener_organizacion_por_codigo,
    obtener_usuario_sesion,
    registrar_vecino,
)
from pre_experimento_pln import (
    ARCHIVOS_DATASET_N10,
    DIRECTORIO_AUDIOS_DEFECTO,
    ETIQUETAS_SEVERIDAD,
    MODELO_WHISPER_DEFECTO,
    cargar_modelo_spacy,
    cargar_modelo_whisper,
    procesar_archivo_audio,
    procesar_audio_en_ram,
)

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
TEMPLATES_DIR = os.path.join(BASE_DIR, "templates")
STATIC_DIR = os.path.join(BASE_DIR, "static")
AUDIOS_DIR = os.path.abspath(os.path.join(BASE_DIR, DIRECTORIO_AUDIOS_DEFECTO))

DEFAULT_GPS = {
    "latitud": -17.3936,
    "longitud": -66.1449,
    "ubicacion": "Campus Central UMSS, Cochabamba",
}


class RegistroSeguridadPayload(BaseModel):
    tipo_entidad: str
    nombre_entidad: str


class RegistroVecinoPayload(BaseModel):
    nombre: str
    apellido: str
    telefono: str
    tipo_entidad: str
    codigo_unico: str
    referencia_ubicacion: str


class LoginPayload(BaseModel):
    rol: str
    codigo_unico: str
    telefono: str | None = None


class GpsPayload(BaseModel):
    usuario_id: int
    organizacion_id: int
    latitud: float = Field(default=DEFAULT_GPS["latitud"])
    longitud: float = Field(default=DEFAULT_GPS["longitud"])
    ubicacion: str = Field(default=DEFAULT_GPS["ubicacion"])


class DatasetRequest(GpsPayload):
    archivo: str


class SosRequest(GpsPayload):
    modo: str = Field(default="hold_2s")


class EstadoAlertaPayload(BaseModel):
    estado_atencion: str


class ConnectionManager:
    """Administra conexiones WebSocket de guardias segmentadas por codigo_unico."""

    def __init__(self) -> None:
        self._salas: dict[str, set[WebSocket]] = {}

    async def connect(self, codigo_unico: str, websocket: WebSocket) -> None:
        await websocket.accept()
        clave = codigo_unico.strip().upper()
        self._salas.setdefault(clave, set()).add(websocket)

    def disconnect(self, codigo_unico: str, websocket: WebSocket) -> None:
        clave = codigo_unico.strip().upper()
        clientes = self._salas.get(clave)
        if not clientes:
            return
        clientes.discard(websocket)
        if not clientes:
            self._salas.pop(clave, None)

    async def broadcast(self, codigo_unico: str, mensaje: dict) -> None:
        clave = codigo_unico.strip().upper()
        clientes = list(self._salas.get(clave, set()))
        desconectados = []
        for ws in clientes:
            try:
                await ws.send_json(mensaje)
            except Exception:
                desconectados.append(ws)
        for ws in desconectados:
            self.disconnect(clave, ws)


ws_manager = ConnectionManager()


@asynccontextmanager
async def lifespan(application: FastAPI):
    """Inicializa SQLite y carga Whisper + spaCy en memoria al iniciar el servidor."""
    init_db()
    application.state.whisper_model = cargar_modelo_whisper(MODELO_WHISPER_DEFECTO)
    application.state.spacy_model = cargar_modelo_spacy()
    yield


app = FastAPI(
    title="Alerta Segura UMSS - Multiorganización PLN + Whisper",
    description="API FastAPI multiorganización con WebSockets para triaje inteligente de alertas.",
    version="2.0.0",
    lifespan=lifespan,
)

os.makedirs(TEMPLATES_DIR, exist_ok=True)
os.makedirs(STATIC_DIR, exist_ok=True)

app.mount("/static", StaticFiles(directory=STATIC_DIR), name="static")
templates = Jinja2Templates(directory=TEMPLATES_DIR)


def _construir_respuesta_triaje(
    resultado: dict,
    alerta_guardada: dict,
    fuente: str,
    archivo: str,
    latitud: float,
    longitud: float,
    ubicacion: str,
    mensaje_estado: str,
) -> dict:
    """Construye la respuesta JSON uniforme incluyendo el registro persistido en SQLite."""
    return {
        "status": "ok",
        "fuente": fuente,
        "archivo": archivo,
        "alerta_id": alerta_guardada["id"],
        "criticidad": resultado["criticidad"],
        "prioridad": resultado["prioridad"],
        "nivel_prioridad": alerta_guardada["nivel_prioridad"],
        "color": resultado["color"],
        "texto_transcrito": resultado["texto_transcrito"],
        "palabras_clave": resultado["palabras_clave"],
        "latencia_segundos": resultado["latencia_segundos"],
        "mensaje_estado": mensaje_estado,
        "gps": {
            "latitud": round(latitud, 6),
            "longitud": round(longitud, 6),
            "ubicacion": ubicacion,
        },
        "alerta": alerta_guardada,
    }


@app.get("/", response_class=HTMLResponse)
async def index(request: Request):
    """Renderiza la aplicación principal (Bienvenida/Auth, Vista Vecino LED y Consola Seguridad)."""
    return templates.TemplateResponse(
        request=request,
        name="index.html",
        context={
            "dataset_audios": ARCHIVOS_DATASET_N10,
            "default_gps": DEFAULT_GPS,
            "tipos_entidad": TIPOS_ENTIDAD,
        },
    )


@app.get("/health")
async def health():
    """Verifica disponibilidad del servidor y de los modelos cargados en memoria."""
    return {
        "status": "ok",
        "whisper_loaded": getattr(app.state, "whisper_model", None) is not None,
        "spacy_loaded": getattr(app.state, "spacy_model", None) is not None,
    }


# ==================== AUTH Y MULTIORGANIZACIÓN ====================


@app.post("/api/auth/registro-seguridad")
async def registro_seguridad(payload: RegistroSeguridadPayload):
    """Crea una organización y cuenta de Personal de Seguridad generando su Código Único."""
    try:
        sesion = crear_organizacion_y_seguridad(
            tipo_entidad=payload.tipo_entidad,
            nombre_entidad=payload.nombre_entidad,
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    return {"status": "ok", "sesion": sesion}


@app.post("/api/auth/registro-vecino")
async def registro_vecino(payload: RegistroVecinoPayload):
    """Registra un vecino/usuario validando que el Código Único exista en SQLite."""
    try:
        sesion = registrar_vecino(
            nombre=payload.nombre,
            apellido=payload.apellido,
            telefono=payload.telefono,
            tipo_entidad=payload.tipo_entidad,
            codigo_unico=payload.codigo_unico,
            referencia_ubicacion=payload.referencia_ubicacion,
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    return {"status": "ok", "sesion": sesion}


@app.post("/api/auth/login")
async def login_usuario(payload: LoginPayload):
    """Inicia sesión como Personal de Seguridad (código) o Vecino (código + teléfono)."""
    try:
        sesion = iniciar_sesion(
            rol=payload.rol,
            codigo_unico=payload.codigo_unico,
            telefono=payload.telefono,
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    return {"status": "ok", "sesion": sesion}


@app.get("/api/auth/sesion/{usuario_id}")
async def validar_sesion(usuario_id: int):
    """Valida una sesión almacenada en localStorage contra SQLite."""
    sesion = obtener_usuario_sesion(usuario_id)
    if not sesion:
        raise HTTPException(status_code=404, detail="La sesión ya no existe en la base de datos.")
    return {"status": "ok", "sesion": sesion}


@app.get("/api/organizaciones/{codigo_unico}")
async def buscar_organizacion(codigo_unico: str):
    """Consulta una organización por su código único."""
    org = obtener_organizacion_por_codigo(codigo_unico)
    if not org:
        raise HTTPException(status_code=404, detail="Código de organización no encontrado.")
    return {"status": "ok", "organizacion": org}


@app.get("/api/organizaciones/{codigo_unico}/exportar-excel")
async def exportar_alertas_excel(codigo_unico: str):
    """Genera y descarga en memoria un reporte .xlsx priorizado de alertas."""
    org = obtener_organizacion_por_codigo(codigo_unico)
    if not org:
        raise HTTPException(status_code=404, detail="Organización no encontrada.")

    datos = listar_alertas_por_organizacion(org["id"])
    alertas = datos["alertas"]

    wb = Workbook()
    ws = wb.active
    ws.title = "Alertas Priorizadas"

    fecha_exp = datetime.now().strftime("%Y-%m-%d %H:%M:%S")
    codigo_limpio = org["codigo_unico"]

    # Encabezado institucional
    ws.merge_cells("A1:J1")
    ws["A1"] = "REPORTE OFICIAL DE ALERTAS DE SEGURIDAD CIUDADANA"
    ws["A1"].font = Font(name="Calibri", size=14, bold=True, color="FFFFFF")
    ws["A1"].fill = PatternFill(start_color="0F172A", end_color="0F172A", fill_type="solid")
    ws["A1"].alignment = Alignment(horizontal="left", vertical="center", indent=1)
    ws.row_dimensions[1].height = 28

    meta_filas = [
        ("Nombre de Entidad:", org["nombre_entidad"], "Tipo de Entidad:", org["tipo_entidad"]),
        ("Código Único:", codigo_limpio, "Fecha de Exportación:", fecha_exp),
        ("Total Alertas:", str(len(alertas)), "Ordenamiento:", "Prioridad (Alta -> Media -> Baja)"),
    ]
    for idx, (k1, v1, k2, v2) in enumerate(meta_filas, start=2):
        ws.cell(row=idx, column=1, value=k1).font = Font(bold=True, color="1E293B")
        ws.cell(row=idx, column=2, value=v1)
        ws.cell(row=idx, column=4, value=k2).font = Font(bold=True, color="1E293B")
        ws.cell(row=idx, column=5, value=v2)

    # Cabecera de tabla (fila 6)
    fila_cabecera = 6
    columnas = [
        "ID",
        "Fecha y Hora",
        "Criticidad",
        "Estado de Atención",
        "Transcripción (Whisper)",
        "Reportante",
        "Teléfono",
        "Ubicación Interna",
        "Coordenadas GPS",
        "Latencia (s)",
    ]

    header_fill = PatternFill(start_color="1E3A8A", end_color="1E3A8A", fill_type="solid")
    header_font = Font(bold=True, color="FFFFFF", size=11)
    thin_border = Border(
        left=Side(style="thin", color="CBD5E1"),
        right=Side(style="thin", color="CBD5E1"),
        top=Side(style="thin", color="CBD5E1"),
        bottom=Side(style="thin", color="CBD5E1"),
    )

    for col_idx, titulo in enumerate(columnas, start=1):
        celda = ws.cell(row=fila_cabecera, column=col_idx, value=titulo)
        celda.fill = header_fill
        celda.font = header_font
        celda.alignment = Alignment(horizontal="center", vertical="center")
        celda.border = thin_border
    ws.row_dimensions[fila_cabecera].height = 24

    rellenos_fila = {
        "Criticidad Alta": PatternFill(start_color="FADBD8", end_color="FADBD8", fill_type="solid"),
        "Criticidad Media": PatternFill(start_color="FEF9E7", end_color="FEF9E7", fill_type="solid"),
        "Criticidad Baja": PatternFill(start_color="D5F5E3", end_color="D5F5E3", fill_type="solid"),
    }

    for offset, alerta in enumerate(alertas, start=1):
        row_idx = fila_cabecera + offset
        valores = [
            alerta["id"],
            alerta["fecha_hora"],
            alerta["criticidad"],
            alerta["estado_atencion"],
            alerta["transcripcion"],
            alerta["reportante_nombre"],
            alerta["reportante_telefono"],
            alerta["referencia_ubicacion"],
            f"{alerta['latitud']:.6f}, {alerta['longitud']:.6f}",
            round(float(alerta["tiempo_computo"]), 2),
        ]
        fill_fila = rellenos_fila.get(alerta["criticidad"])
        for col_idx, val in enumerate(valores, start=1):
            celda = ws.cell(row=row_idx, column=col_idx, value=val)
            if fill_fila:
                celda.fill = fill_fila
            celda.border = thin_border
            celda.alignment = Alignment(
                vertical="center",
                wrap_text=(col_idx == 5),
                horizontal="center" if col_idx in (1, 3, 4, 10) else "left",
            )
            if col_idx == 3:
                celda.font = Font(bold=True)

    anchos = {
        "A": 8,
        "B": 20,
        "C": 18,
        "D": 18,
        "E": 46,
        "F": 24,
        "G": 15,
        "H": 24,
        "I": 24,
        "J": 13,
    }
    for col_letra, ancho in anchos.items():
        ws.column_dimensions[col_letra].width = ancho

    ws.freeze_panes = "A7"

    buffer = io.BytesIO()
    wb.save(buffer)
    buffer.seek(0)

    nombre_archivo = f"reporte_alertas_{codigo_limpio}.xlsx"
    return StreamingResponse(
        buffer,
        media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        headers={"Content-Disposition": f'attachment; filename="{nombre_archivo}"'},
    )


# ==================== DATASET Y AUDIOS ====================


@app.get("/api/dataset")
async def listar_dataset():
    """Lista los 10 audios exactos del pre-experimento disponibles en audios_prueba/."""
    items = []
    for idx, nombre in enumerate(ARCHIVOS_DATASET_N10, 1):
        ruta = os.path.join(AUDIOS_DIR, nombre)
        items.append({
            "numero": idx,
            "archivo": nombre,
            "disponible": os.path.isfile(ruta),
        })
    return {"total": len(items), "audios": items}


@app.get("/audios/{nombre_archivo}")
async def obtener_audio_dataset(nombre_archivo: str):
    """Sirve un audio del dataset N=10 para reproducción previa segura."""
    if nombre_archivo not in ARCHIVOS_DATASET_N10:
        raise HTTPException(status_code=404, detail="Archivo fuera del dataset autorizado.")
    ruta = os.path.join(AUDIOS_DIR, nombre_archivo)
    if not os.path.isfile(ruta):
        raise HTTPException(status_code=404, detail="Archivo no encontrado en audios_prueba/.")
    return FileResponse(ruta, media_type="audio/ogg", filename=nombre_archivo)


# ==================== ALERTAS, TRIAJE Y WEBSOCKET ====================


@app.get("/api/alertas/{organizacion_id}")
async def obtener_alertas_organizacion(organizacion_id: int):
    """Retorna la cola priorizada (Alta->Media->Baja) de alertas de la organización."""
    return listar_alertas_por_organizacion(organizacion_id)


@app.patch("/api/alertas/{alerta_id}/estado")
async def cambiar_estado_alerta(alerta_id: int, payload: EstadoAlertaPayload):
    """Actualiza el estado de atención y sincroniza por WebSocket a los guardias."""
    try:
        alerta_actualizada = actualizar_estado_alerta(
            alerta_id=alerta_id,
            estado_atencion=payload.estado_atencion,
        )
    except LookupError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc

    await ws_manager.broadcast(
        alerta_actualizada["codigo_unico"],
        {"tipo": "estado_actualizado", "alerta": alerta_actualizada},
    )
    return {"status": "ok", "alerta": alerta_actualizada}


@app.websocket("/ws/seguridad/{codigo_unico}")
async def websocket_seguridad(websocket: WebSocket, codigo_unico: str):
    """Canal WebSocket en tiempo real filtrado exclusivamente por codigo_unico."""
    org = obtener_organizacion_por_codigo(codigo_unico)
    if not org:
        await websocket.close(code=4004)
        return

    await ws_manager.connect(org["codigo_unico"], websocket)
    try:
        snapshot = listar_alertas_por_organizacion(org["id"])
        await websocket.send_json({
            "tipo": "snapshot",
            "organizacion": org,
            **snapshot,
        })
        while True:
            mensaje = await websocket.receive_text()
            if mensaje == "ping":
                await websocket.send_json({"tipo": "pong"})
    except WebSocketDisconnect:
        ws_manager.disconnect(org["codigo_unico"], websocket)
    except Exception:
        ws_manager.disconnect(org["codigo_unico"], websocket)


async def _persistir_y_notificar(
    organizacion_id: int,
    usuario_id: int,
    resultado: dict,
    latitud: float,
    longitud: float,
    ubicacion: str,
) -> dict:
    """Guarda la alerta en SQLite y la emite por WebSocket solo a la organización dueña."""
    try:
        alerta_guardada = guardar_alerta(
            organizacion_id=organizacion_id,
            usuario_id=usuario_id,
            criticidad=resultado["criticidad"],
            transcripcion=resultado["texto_transcrito"],
            latitud=latitud,
            longitud=longitud,
            referencia_gps=ubicacion,
            tiempo_computo=resultado["latencia_segundos"],
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc

    await ws_manager.broadcast(
        alerta_guardada["codigo_unico"],
        {"tipo": "nueva_alerta", "alerta": alerta_guardada},
    )
    return alerta_guardada


@app.post("/procesar-audio")
async def procesar_audio(
    file: UploadFile = File(...),
    usuario_id: int = Form(...),
    organizacion_id: int = Form(...),
    latitud: float = Form(DEFAULT_GPS["latitud"]),
    longitud: float = Form(DEFAULT_GPS["longitud"]),
    ubicacion: str = Form(DEFAULT_GPS["ubicacion"]),
):
    """Procesa en RAM una nota de voz, guarda en SQLite y emite por WebSocket."""
    audio_bytes = await file.read()
    if not audio_bytes:
        raise HTTPException(status_code=400, detail="El archivo de audio recibido está vacío.")

    try:
        resultado = await run_in_threadpool(
            procesar_audio_en_ram,
            audio_bytes,
            app.state.whisper_model,
            app.state.spacy_model,
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except Exception as exc:
        raise HTTPException(
            status_code=422,
            detail=f"No se pudo decodificar el audio en RAM con soundfile: {exc}",
        ) from exc

    alerta_guardada = await _persistir_y_notificar(
        organizacion_id=organizacion_id,
        usuario_id=usuario_id,
        resultado=resultado,
        latitud=latitud,
        longitud=longitud,
        ubicacion=ubicacion,
    )

    return _construir_respuesta_triaje(
        resultado=resultado,
        alerta_guardada=alerta_guardada,
        fuente="nota_voz",
        archivo=file.filename or "nota_voz.wav",
        latitud=latitud,
        longitud=longitud,
        ubicacion=ubicacion,
        mensaje_estado="Nota de voz analizada y enviada a Seguridad",
    )


@app.post("/procesar-dataset")
async def procesar_dataset(payload: DatasetRequest):
    """Ejecuta Whisper + spaCy sobre un audio del dataset N=10, guarda y emite por WebSocket."""
    if payload.archivo not in ARCHIVOS_DATASET_N10:
        raise HTTPException(
            status_code=400,
            detail=f"Audio '{payload.archivo}' no pertenece al dataset N=10 autorizado.",
        )

    ruta_audio = os.path.join(AUDIOS_DIR, payload.archivo)
    if not os.path.isfile(ruta_audio):
        raise HTTPException(
            status_code=404,
            detail=f"No se encontró '{payload.archivo}' en '{DIRECTORIO_AUDIOS_DEFECTO}'.",
        )

    try:
        resultado = await run_in_threadpool(
            procesar_archivo_audio,
            ruta_audio,
            app.state.whisper_model,
            app.state.spacy_model,
        )
    except Exception as exc:
        raise HTTPException(
            status_code=500,
            detail=f"Error procesando '{payload.archivo}': {exc}",
        ) from exc

    alerta_guardada = await _persistir_y_notificar(
        organizacion_id=payload.organizacion_id,
        usuario_id=payload.usuario_id,
        resultado=resultado,
        latitud=payload.latitud,
        longitud=payload.longitud,
        ubicacion=payload.ubicacion,
    )

    return _construir_respuesta_triaje(
        resultado=resultado,
        alerta_guardada=alerta_guardada,
        fuente="dataset_n10",
        archivo=payload.archivo,
        latitud=payload.latitud,
        longitud=payload.longitud,
        ubicacion=payload.ubicacion,
        mensaje_estado=f"Audio de prueba procesado ({payload.archivo}) y enviado a Seguridad",
    )


@app.post("/alerta-sos")
async def alerta_sos(payload: SosRequest):
    """Dispara alerta silenciosa de Criticidad Alta, la persiste y la transmite por WebSocket."""
    t_inicio = time.perf_counter()
    meta_alta = ETIQUETAS_SEVERIDAD["ALTA"]
    latencia_seg = round(time.perf_counter() - t_inicio, 4)

    resultado = {
        "prioridad": "ALTA",
        "criticidad": meta_alta["criticidad"],
        "color": meta_alta["color"],
        "texto_transcrito": "Alerta silenciosa SOS activada sin nota de voz (botón de pánico).",
        "palabras_clave": f"Botón SOS ({payload.modo})",
        "latencia_segundos": latencia_seg,
    }

    alerta_guardada = await _persistir_y_notificar(
        organizacion_id=payload.organizacion_id,
        usuario_id=payload.usuario_id,
        resultado=resultado,
        latitud=payload.latitud,
        longitud=payload.longitud,
        ubicacion=payload.ubicacion,
    )

    return _construir_respuesta_triaje(
        resultado=resultado,
        alerta_guardada=alerta_guardada,
        fuente="sos_panico",
        archivo="SOS_INMEDIATO",
        latitud=payload.latitud,
        longitud=payload.longitud,
        ubicacion=payload.ubicacion,
        mensaje_estado="ALERTA ENVIADA A SEGURIDAD Y CONTACTOS DE CONFIANZA",
    )
