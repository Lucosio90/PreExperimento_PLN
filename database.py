import os
import random
import sqlite3
from contextlib import contextmanager
from datetime import datetime

DB_PATH = os.path.join(os.path.dirname(os.path.abspath(__file__)), "alerta_segura.db")

TIPOS_ENTIDAD = (
    "Condominio",
    "Urbanización",
    "Universidad / Institución",
    "Empresa",
)

PREFIJOS_ENTIDAD = {
    "Condominio": "COND",
    "Urbanización": "URB",
    "Universidad / Institución": "INST",
    "Empresa": "EMP",
}

PRIORIDAD_POR_CRITICIDAD = {
    "Criticidad Alta": 1,
    "Criticidad Media": 2,
    "Criticidad Baja": 3,
}

COLOR_POR_CRITICIDAD = {
    "Criticidad Alta": "rojo",
    "Criticidad Media": "amarillo",
    "Criticidad Baja": "verde",
}

ESTADOS_ATENCION = (
    "Pendiente",
    "En camino",
    "Atendido",
)


@contextmanager
def get_connection(db_path: str = DB_PATH):
    """Abre, gestiona transacción y cierra limpiamente la conexión SQLite."""
    conn = sqlite3.connect(db_path, check_same_thread=False)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA foreign_keys = ON;")
    try:
        yield conn
        conn.commit()
    except Exception:
        conn.rollback()
        raise
    finally:
        conn.close()


def init_db(db_path: str = DB_PATH) -> None:
    """Inicializa las 3 tablas del sistema multiorganización (sin estado de atención)."""
    with get_connection(db_path) as conn:
        conn.executescript(
            """
            CREATE TABLE IF NOT EXISTS organizaciones (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                codigo_unico TEXT NOT NULL UNIQUE,
                tipo_entidad TEXT NOT NULL,
                nombre_entidad TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS usuarios (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                nombre TEXT,
                apellido TEXT,
                telefono TEXT,
                rol TEXT NOT NULL CHECK (rol IN ('vecino', 'seguridad')),
                organizacion_id INTEGER NOT NULL,
                referencia_ubicacion TEXT,
                FOREIGN KEY (organizacion_id) REFERENCES organizaciones(id) ON DELETE CASCADE
            );

            CREATE TABLE IF NOT EXISTS alertas (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                organizacion_id INTEGER NOT NULL,
                usuario_id INTEGER NOT NULL,
                criticidad TEXT NOT NULL CHECK (criticidad IN ('Criticidad Alta', 'Criticidad Media', 'Criticidad Baja')),
                nivel_prioridad INTEGER NOT NULL CHECK (nivel_prioridad IN (1, 2, 3)),
                transcripcion TEXT NOT NULL,
                latitud REAL NOT NULL,
                longitud REAL NOT NULL,
                referencia_gps TEXT NOT NULL,
                tiempo_computo REAL NOT NULL,
                fecha_hora TEXT NOT NULL,
                estado_atencion TEXT NOT NULL DEFAULT 'Pendiente' CHECK (estado_atencion IN ('Pendiente', 'En camino', 'Atendido')),
                FOREIGN KEY (organizacion_id) REFERENCES organizaciones(id) ON DELETE CASCADE,
                FOREIGN KEY (usuario_id) REFERENCES usuarios(id) ON DELETE CASCADE
            );

            CREATE INDEX IF NOT EXISTS idx_alertas_org_prio
                ON alertas (organizacion_id, nivel_prioridad ASC, id DESC);
            """
        )

        # Migración automática si la tabla alertas ya existía sin estado_atencion
        columnas = [
            fila["name"]
            for fila in conn.execute("PRAGMA table_info(alertas)").fetchall()
        ]
        if "estado_atencion" not in columnas:
            conn.execute(
                "ALTER TABLE alertas ADD COLUMN estado_atencion TEXT NOT NULL DEFAULT 'Pendiente'"
            )


def _generar_codigo_unico(conn: sqlite3.Connection, tipo_entidad: str) -> str:
    """Genera un código único alfanumérico corto (ej. COND-4821) no repetido."""
    prefijo = PREFIJOS_ENTIDAD.get(tipo_entidad, "ORG")
    for _ in range(100):
        numero = random.randint(1000, 9999)
        codigo = f"{prefijo}-{numero}"
        existe = conn.execute(
            "SELECT 1 FROM organizaciones WHERE codigo_unico = ?",
            (codigo,),
        ).fetchone()
        if not existe:
            return codigo
    raise RuntimeError("No se pudo generar un código único disponible.")


def _formatear_sesion(row: sqlite3.Row) -> dict:
    """Convierte una fila unida usuario+organización en el objeto de sesión estándar."""
    return {
        "usuario_id": row["usuario_id"],
        "rol": row["rol"],
        "nombre": row["nombre"],
        "apellido": row["apellido"],
        "telefono": row["telefono"],
        "referencia_ubicacion": row["referencia_ubicacion"],
        "organizacion_id": row["organizacion_id"],
        "codigo_unico": row["codigo_unico"],
        "tipo_entidad": row["tipo_entidad"],
        "nombre_entidad": row["nombre_entidad"],
    }


def crear_organizacion_y_seguridad(
    tipo_entidad: str,
    nombre_entidad: str,
    db_path: str = DB_PATH,
) -> dict:
    """Registra una organización y su cuenta de Personal de Seguridad sin datos personales."""
    tipo_limpio = (tipo_entidad or "").strip()
    nombre_limpio = (nombre_entidad or "").strip()

    if tipo_limpio not in TIPOS_ENTIDAD:
        raise ValueError("Selecciona un Tipo de entidad válido.")
    if len(nombre_limpio) < 2:
        raise ValueError("Ingresa el Nombre de la entidad (mínimo 2 caracteres).")

    with get_connection(db_path) as conn:
        codigo_unico = _generar_codigo_unico(conn, tipo_limpio)
        cur_org = conn.execute(
            "INSERT INTO organizaciones (codigo_unico, tipo_entidad, nombre_entidad) VALUES (?, ?, ?)",
            (codigo_unico, tipo_limpio, nombre_limpio),
        )
        org_id = cur_org.lastrowid

        cur_usr = conn.execute(
            """
            INSERT INTO usuarios (nombre, apellido, telefono, rol, organizacion_id, referencia_ubicacion)
            VALUES (NULL, NULL, NULL, 'seguridad', ?, NULL)
            """,
            (org_id,),
        )
        usr_id = cur_usr.lastrowid

        fila = conn.execute(
            """
            SELECT u.id AS usuario_id, u.rol, u.nombre, u.apellido, u.telefono, u.referencia_ubicacion,
                   o.id AS organizacion_id, o.codigo_unico, o.tipo_entidad, o.nombre_entidad
            FROM usuarios u
            JOIN organizaciones o ON o.id = u.organizacion_id
            WHERE u.id = ?
            """,
            (usr_id,),
        ).fetchone()
        return _formatear_sesion(fila)


def registrar_vecino(
    nombre: str,
    apellido: str,
    telefono: str,
    tipo_entidad: str,
    codigo_unico: str,
    referencia_ubicacion: str,
    db_path: str = DB_PATH,
) -> dict:
    """Registra un vecino/usuario validando que el Código Único de Organización exista."""
    nombre_l = (nombre or "").strip()
    apellido_l = (apellido or "").strip()
    telefono_l = (telefono or "").strip()
    tipo_l = (tipo_entidad or "").strip()
    codigo_l = (codigo_unico or "").strip().upper()
    ubicacion_l = (referencia_ubicacion or "").strip()

    if not nombre_l or not apellido_l:
        raise ValueError("Nombre y Apellido son obligatorios para Vecino / Usuario.")
    if len(telefono_l) < 5:
        raise ValueError("Ingresa un Número de teléfono válido.")
    if not codigo_l:
        raise ValueError("Ingresa el Código Único de la Organización.")
    if not ubicacion_l:
        raise ValueError("Ingresa tu Ubicación Interna (Casa/Bloque/Oficina).")

    with get_connection(db_path) as conn:
        org = conn.execute(
            "SELECT * FROM organizaciones WHERE codigo_unico = ?",
            (codigo_l,),
        ).fetchone()
        if not org:
            raise ValueError(
                f"El Código Único '{codigo_l}' no existe. Solicita el código correcto a Seguridad."
            )

        if tipo_l and org["tipo_entidad"] != tipo_l:
            raise ValueError(
                f"El código '{codigo_l}' pertenece a '{org['tipo_entidad']}' ({org['nombre_entidad']}), no a '{tipo_l}'."
            )

        cur_usr = conn.execute(
            """
            INSERT INTO usuarios (nombre, apellido, telefono, rol, organizacion_id, referencia_ubicacion)
            VALUES (?, ?, ?, 'vecino', ?, ?)
            """,
            (nombre_l, apellido_l, telefono_l, org["id"], ubicacion_l),
        )
        usr_id = cur_usr.lastrowid

        fila = conn.execute(
            """
            SELECT u.id AS usuario_id, u.rol, u.nombre, u.apellido, u.telefono, u.referencia_ubicacion,
                   o.id AS organizacion_id, o.codigo_unico, o.tipo_entidad, o.nombre_entidad
            FROM usuarios u
            JOIN organizaciones o ON o.id = u.organizacion_id
            WHERE u.id = ?
            """,
            (usr_id,),
        ).fetchone()
        return _formatear_sesion(fila)


def iniciar_sesion(
    rol: str,
    codigo_unico: str,
    telefono: str | None = None,
    db_path: str = DB_PATH,
) -> dict:
    """Inicia sesión de Seguridad (solo código) o de Vecino (código + teléfono)."""
    rol_l = (rol or "").strip().lower()
    codigo_l = (codigo_unico or "").strip().upper()

    if rol_l not in ("vecino", "seguridad"):
        raise ValueError("Rol inválido.")
    if not codigo_l:
        raise ValueError("Ingresa el Código Único de la Organización.")

    with get_connection(db_path) as conn:
        org = conn.execute(
            "SELECT * FROM organizaciones WHERE codigo_unico = ?",
            (codigo_l,),
        ).fetchone()
        if not org:
            raise ValueError(f"No existe ninguna organización con el código '{codigo_l}'.")

        if rol_l == "seguridad":
            fila = conn.execute(
                """
                SELECT u.id AS usuario_id, u.rol, u.nombre, u.apellido, u.telefono, u.referencia_ubicacion,
                       o.id AS organizacion_id, o.codigo_unico, o.tipo_entidad, o.nombre_entidad
                FROM usuarios u
                JOIN organizaciones o ON o.id = u.organizacion_id
                WHERE u.organizacion_id = ? AND u.rol = 'seguridad'
                ORDER BY u.id ASC LIMIT 1
                """,
                (org["id"],),
            ).fetchone()
            if not fila:
                cur_usr = conn.execute(
                    """
                    INSERT INTO usuarios (nombre, apellido, telefono, rol, organizacion_id, referencia_ubicacion)
                    VALUES (NULL, NULL, NULL, 'seguridad', ?, NULL)
                    """,
                    (org["id"],),
                )
                fila = conn.execute(
                    """
                    SELECT u.id AS usuario_id, u.rol, u.nombre, u.apellido, u.telefono, u.referencia_ubicacion,
                           o.id AS organizacion_id, o.codigo_unico, o.tipo_entidad, o.nombre_entidad
                    FROM usuarios u
                    JOIN organizaciones o ON o.id = u.organizacion_id
                    WHERE u.id = ?
                    """,
                    (cur_usr.lastrowid,),
                ).fetchone()
            return _formatear_sesion(fila)

        telefono_l = (telefono or "").strip()
        if not telefono_l:
            raise ValueError("Ingresa tu número de teléfono registrado para iniciar sesión.")

        fila = conn.execute(
            """
            SELECT u.id AS usuario_id, u.rol, u.nombre, u.apellido, u.telefono, u.referencia_ubicacion,
                   o.id AS organizacion_id, o.codigo_unico, o.tipo_entidad, o.nombre_entidad
            FROM usuarios u
            JOIN organizaciones o ON o.id = u.organizacion_id
            WHERE u.organizacion_id = ? AND u.rol = 'vecino' AND u.telefono = ?
            ORDER BY u.id DESC LIMIT 1
            """,
            (org["id"], telefono_l),
        ).fetchone()
        if not fila:
            raise ValueError(
                f"No encontramos un vecino con teléfono '{telefono_l}' en '{org['nombre_entidad']}'."
            )
        return _formatear_sesion(fila)


def obtener_usuario_sesion(usuario_id: int, db_path: str = DB_PATH) -> dict | None:
    """Obtiene los datos actualizados de sesión para validar localStorage."""
    with get_connection(db_path) as conn:
        fila = conn.execute(
            """
            SELECT u.id AS usuario_id, u.rol, u.nombre, u.apellido, u.telefono, u.referencia_ubicacion,
                   o.id AS organizacion_id, o.codigo_unico, o.tipo_entidad, o.nombre_entidad
            FROM usuarios u
            JOIN organizaciones o ON o.id = u.organizacion_id
            WHERE u.id = ?
            """,
            (usuario_id,),
        ).fetchone()
        return _formatear_sesion(fila) if fila else None


def obtener_organizacion_por_codigo(codigo_unico: str, db_path: str = DB_PATH) -> dict | None:
    """Busca una organización por su código único."""
    codigo_l = (codigo_unico or "").strip().upper()
    with get_connection(db_path) as conn:
        fila = conn.execute(
            "SELECT id, codigo_unico, tipo_entidad, nombre_entidad FROM organizaciones WHERE codigo_unico = ?",
            (codigo_l,),
        ).fetchone()
        return dict(fila) if fila else None


def _formatear_alerta(row: sqlite3.Row) -> dict:
    """Serializa una alerta unida con los datos del reportante y su organización."""
    criticidad = row["criticidad"]
    nombre_comp = " ".join(p for p in (row["nombre"], row["apellido"]) if p).strip() or "Usuario Anónimo"
    return {
        "id": row["id"],
        "organizacion_id": row["organizacion_id"],
        "codigo_unico": row["codigo_unico"],
        "nombre_entidad": row["nombre_entidad"],
        "tipo_entidad": row["tipo_entidad"],
        "usuario_id": row["usuario_id"],
        "reportante_nombre": nombre_comp,
        "reportante_telefono": row["telefono"] or "Sin teléfono",
        "referencia_ubicacion": row["referencia_ubicacion"] or "Sin referencia interna",
        "criticidad": criticidad,
        "nivel_prioridad": row["nivel_prioridad"],
        "color": COLOR_POR_CRITICIDAD[criticidad],
        "transcripcion": row["transcripcion"],
        "latitud": row["latitud"],
        "longitud": row["longitud"],
        "referencia_gps": row["referencia_gps"],
        "tiempo_computo": row["tiempo_computo"],
        "fecha_hora": row["fecha_hora"],
        "estado_atencion": row["estado_atencion"] if "estado_atencion" in row.keys() and row["estado_atencion"] else "Pendiente",
    }


def guardar_alerta(
    organizacion_id: int,
    usuario_id: int,
    criticidad: str,
    transcripcion: str,
    latitud: float,
    longitud: float,
    referencia_gps: str,
    tiempo_computo: float,
    fecha_hora: str | None = None,
    db_path: str = DB_PATH,
) -> dict:
    """Guarda una alerta en SQLite y devuelve el registro enriquecido para push en tiempo real."""
    if criticidad not in PRIORIDAD_POR_CRITICIDAD:
        raise ValueError(f"Criticidad inválida: {criticidad}")

    nivel_prioridad = PRIORIDAD_POR_CRITICIDAD[criticidad]
    fecha_val = fecha_hora or datetime.now().strftime("%Y-%m-%d %H:%M:%S")

    with get_connection(db_path) as conn:
        usuario = conn.execute(
            "SELECT id, organizacion_id FROM usuarios WHERE id = ?",
            (usuario_id,),
        ).fetchone()
        if not usuario or usuario["organizacion_id"] != organizacion_id:
            raise ValueError("El usuario no pertenece a la organización indicada.")

        cur = conn.execute(
            """
            INSERT INTO alertas (
                organizacion_id, usuario_id, criticidad, nivel_prioridad,
                transcripcion, latitud, longitud, referencia_gps, tiempo_computo, fecha_hora,
                estado_atencion
            )
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'Pendiente')
            """,
            (
                organizacion_id,
                usuario_id,
                criticidad,
                nivel_prioridad,
                transcripcion,
                float(latitud),
                float(longitud),
                referencia_gps,
                float(tiempo_computo),
                fecha_val,
            ),
        )
        alerta_id = cur.lastrowid

        fila = conn.execute(
            """
            SELECT a.*, u.nombre, u.apellido, u.telefono, u.referencia_ubicacion,
                   o.codigo_unico, o.nombre_entidad, o.tipo_entidad
            FROM alertas a
            JOIN usuarios u ON u.id = a.usuario_id
            JOIN organizaciones o ON o.id = a.organizacion_id
            WHERE a.id = ?
            """,
            (alerta_id,),
        ).fetchone()
        return _formatear_alerta(fila)


def listar_alertas_por_organizacion(organizacion_id: int, db_path: str = DB_PATH) -> dict:
    """Devuelve alertas ordenadas por nivel_prioridad ASC, id DESC y contadores por nivel."""
    with get_connection(db_path) as conn:
        filas = conn.execute(
            """
            SELECT a.*, u.nombre, u.apellido, u.telefono, u.referencia_ubicacion,
                   o.codigo_unico, o.nombre_entidad, o.tipo_entidad
            FROM alertas a
            JOIN usuarios u ON u.id = a.usuario_id
            JOIN organizaciones o ON o.id = a.organizacion_id
            WHERE a.organizacion_id = ?
            ORDER BY a.nivel_prioridad ASC, a.id DESC
            """,
            (organizacion_id,),
        ).fetchall()

    alertas = [_formatear_alerta(f) for f in filas]
    contadores = {
        "alta": sum(1 for a in alertas if a["nivel_prioridad"] == 1),
        "media": sum(1 for a in alertas if a["nivel_prioridad"] == 2),
        "baja": sum(1 for a in alertas if a["nivel_prioridad"] == 3),
        "total": len(alertas),
    }
    return {"alertas": alertas, "contadores": contadores}


def actualizar_estado_alerta(
    alerta_id: int,
    estado_atencion: str,
    db_path: str = DB_PATH,
) -> dict:
    """Actualiza el estado_atencion de una alerta y devuelve el registro enriquecido."""
    estado_limpio = (estado_atencion or "").strip()
    if estado_limpio not in ESTADOS_ATENCION:
        raise ValueError(
            f"Estado inválido '{estado_limpio}'. Debe ser uno de: {', '.join(ESTADOS_ATENCION)}."
        )

    with get_connection(db_path) as conn:
        existe = conn.execute(
            "SELECT id FROM alertas WHERE id = ?",
            (alerta_id,),
        ).fetchone()
        if not existe:
            raise LookupError(f"Alerta #{alerta_id} no encontrada.")

        conn.execute(
            "UPDATE alertas SET estado_atencion = ? WHERE id = ?",
            (estado_limpio, alerta_id),
        )

        fila = conn.execute(
            """
            SELECT a.*, u.nombre, u.apellido, u.telefono, u.referencia_ubicacion,
                   o.codigo_unico, o.nombre_entidad, o.tipo_entidad
            FROM alertas a
            JOIN usuarios u ON u.id = a.usuario_id
            JOIN organizaciones o ON o.id = a.organizacion_id
            WHERE a.id = ?
            """,
            (alerta_id,),
        ).fetchone()
        return _formatear_alerta(fila)
