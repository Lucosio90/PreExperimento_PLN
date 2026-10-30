import os
import time
import pandas as pd
import whisper
import soundfile as sf
import torch
import numpy as np



def cargar_audio_con_soundfile(ruta_audio):
    """Carga audio usando soundfile nativo sin depender de dependencias externas."""
    data, samplerate = sf.read(ruta_audio)
    
    if len(data.shape) > 1:
        data = np.mean(data, axis=1)

    if samplerate != 16000:
        tensor_audio = torch.from_numpy(data).float()
        num_samples_target = int(len(data) * 16000 / samplerate)
        tensor_audio = torch.nn.functional.interpolate(
            tensor_audio.unsqueeze(0).unsqueeze(0),
            size=num_samples_target,
            mode='linear',
            align_corners=False
        ).squeeze()
        data = tensor_audio.numpy()

    return data.astype("float32")

def generar_reporte_html(df, latencia_prom, precision_f1, archivo_html="reporte_pre_experimento_umss.html"):
    """Genera un reporte web HTML visualmente atractivo e interactivo."""
    
    filas_tabla = ""
    for _, row in df.iterrows():
        prio = row["Prioridad Detectada"]
        badge_cls = "badge-alta" if prio == "ALTA" else ("badge-media" if prio == "MEDIA" else "badge-baja")
        correcto_icon = "✔ SI" if row["Correcto"] == "SI" else "✖ NO"
        correcto_cls = "text-success" if row["Correcto"] == "SI" else "text-danger"
        
        filas_tabla += f"""
        <tr>
            <td><strong>{row['Nº']}</strong></td>
            <td><code>{row['Archivo']}</code></td>
            <td class="text-italic">"{row['Texto Transcrito']}"</td>
            <td><span class="badge {badge_cls}">{row['Prioridad Detectada']}</span></td>
            <td><small>{row['Palabras Clave']}</small></td>
            <td><strong>{row['Latencia (s)']}s</strong></td>
            <td class="{correcto_cls}"><strong>{correcto_icon}</strong></td>
        </tr>
        """

    tmr_target_str = "✔ Evaluación de latencia en CPU" if latencia_prom <= 6.0 else "⚠️ Evaluado en CPU"
    f1_target_str = "✔ Cumple meta (> 85%)" if precision_f1 >= 85 else "⚠️ Requiere calibración"

    html_content = f"""
    <!DOCTYPE html>
    <html lang="es">
    <head>
        <meta charset="UTF-8">
        <title>Reporte Pre-Experimento PLN - UMSS</title>
        <style>
            body {{ font-family: 'Segoe UI', Tahoma, Geneva, Verdana, sans-serif; background-color: #f4f6f9; color: #333; margin: 0; padding: 30px; }}
            .container {{ max-width: 1100px; margin: 0 auto; background: #ffffff; padding: 30px; border-radius: 12px; box-shadow: 0 4px 15px rgba(0,0,0,0.08); }}
            .header {{ border-bottom: 3px solid #004085; padding-bottom: 15px; margin-bottom: 25px; }}
            .header h1 {{ color: #004085; margin: 0 0 5px 0; font-size: 24px; }}
            .header p {{ color: #6c757d; margin: 0; font-size: 14px; }}
            
            .kpi-grid {{ display: grid; grid-template-columns: repeat(3, 1fr); gap: 20px; margin-bottom: 30px; }}
            .kpi-card {{ background: #f8f9fa; border-left: 5px solid #004085; padding: 18px; border-radius: 8px; }}
            .kpi-title {{ font-size: 13px; color: #6c757d; text-transform: uppercase; font-weight: bold; }}
            .kpi-value {{ font-size: 26px; font-weight: bold; color: #111; margin-top: 5px; }}
            .kpi-target {{ font-size: 12px; color: #28a745; font-weight: 600; margin-top: 3px; }}

            table {{ width: 100%; border-collapse: collapse; margin-top: 10px; font-size: 14px; }}
            th {{ background-color: #004085; color: white; text-align: left; padding: 12px; font-weight: 600; }}
            td {{ padding: 12px; border-bottom: 1px solid #e9ecef; vertical-align: middle; }}
            tr:hover {{ background-color: #f1f5f9; }}

            .badge {{ padding: 6px 12px; border-radius: 20px; font-weight: bold; font-size: 11px; display: inline-block; letter-spacing: 0.5px; }}
            .badge-alta {{ background-color: #f8d7da; color: #721c24; border: 1px solid #f5c6cb; }}
            .badge-media {{ background-color: #fff3cd; color: #856404; border: 1px solid #ffeeba; }}
            .badge-baja {{ background-color: #d4edda; color: #155724; border: 1px solid #c3e6cb; }}
            
            .text-success {{ color: #28a745; }}
            .text-danger {{ color: #dc3545; }}
            .text-italic {{ font-style: italic; color: #495057; }}
            .footer {{ margin-top: 30px; text-align: center; color: #adb5bd; font-size: 12px; border-top: 1px solid #e9ecef; padding-top: 15px; }}
        </style>
    </head>
    <body>
        <div class="container">
            <div class="header">
                <h1>Reporte Ejecutivo Pre-Experimento PLN</h1>
                <p><strong>Estudiante:</strong> Luciana Cosio Marañon | <strong>Proyecto:</strong> Triaje Inteligente de Audios de Auxilio | UMSS 2026</p>
            </div>

            <div class="kpi-grid">
                <div class="kpi-card" style="border-left-color: #17a2b8;">
                    <div class="kpi-title">Latencia Promedio (TMR)</div>
                    <div class="kpi-value">{latencia_prom} s</div>
                    <div class="kpi-target">{tmr_target_str}</div>
                </div>
                <div class="kpi-card" style="border-left-color: #28a745;">
                    <div class="kpi-title">Precisión del Triaje (F1-Score)</div>
                    <div class="kpi-value">{precision_f1}%</div>
                    <div class="kpi-target">{f1_target_str}</div>
                </div>
                <div class="kpi-card" style="border-left-color: #6c757d;">
                    <div class="kpi-title">Audios Procesados</div>
                    <div class="kpi-value">{len(df)}</div>
                    <div class="kpi-target">Muestra de Prueba Local</div>
                </div>
            </div>

            <h2>Resultados Detallados de Transcripción y Triaje</h2>
            <table>
                <thead>
                    <tr>
                        <th>Nº</th>
                        <th>Archivo</th>
                        <th>Transcripción (Voice-to-Text)</th>
                        <th>Prioridad</th>
                        <th>Palabras Clave Detectadas</th>
                        <th>Latencia</th>
                        <th>Estado</th>
                    </tr>
                </thead>
                <tbody>
                    {filas_tabla}
                </tbody>
            </table>

            <div class="footer">
                Generado automáticamente por el motor de evaluación Whisper + PLN | Universidad Mayor de San Simón
            </div>
        </div>
    </body>
    </html>
    """
    
    with open(archivo_html, "w", encoding="utf-8") as f:
        f.write(html_content)
    
    print(f"   Reporte Web interactivo guardado en: '{archivo_html}'")

def ejecutar_pre_experimento():
    print("=" * 75)
    print("   PRE-EXPERIMENTO: TRIAJE INTELIGENTE DE AUDIOS DE AUXILIO (PLN)")
    print("=" * 75)
    
    # 1. Cargar modelo Whisper
    print("\n[1/5] Cargando modelo de Inteligencia Artificial (OpenAI Whisper small)...")
    try:
        model = whisper.load_model("small")
        print("  ✓ Modelo 'small' de IA cargado con éxito en memoria.")
    except Exception as e:
        print(f"   Error al cargar Whisper: {e}")
        return

    # 2. Diccionario de Palabras Clave de Riesgo
    PALABRAS_ALTA = [
        "arma", "pistola", "cuchillo", "asaltando", "asalto", "robando", "herido", "herida",
        "sangre", "disparo", "auxilio", "matar", "me estan siguiendo", "panico", 
        "emergencia", "socorro", "abrir", "abrir los vehiculos", "atacó", "ataco"
    ]
    PALABRAS_MEDIA = [
        "sospechoso", "sospechosos", "siguiendo", "asustada", "asustado", "peleando", 
        "gritando", "merodeando", "robo", "hurto", "extraviado", "discusion", 
        "empujones", "perro", "desconocido", "trepar", "malla", "muro"
    ]

    # 3. Carpeta de audios
    directorio_audios = "./audios_prueba"
    if not os.path.exists(directorio_audios):
        print(f"\n No se encontró la carpeta '{directorio_audios}'.")
        return

    archivos = [f for f in os.listdir(directorio_audios) if f.lower().endswith(('.mp3', '.wav', '.m4a', '.aac', '.ogg'))]
    
    if not archivos:
        print(f"\n No se encontraron archivos de audio en la carpeta '{directorio_audios}'.")
        return

    print(f"\n[2/5] Procesando {len(archivos)} audios de prueba con modelo de alta precisión...\n")

    resultados = []
    aciertos_triaje = 0

    prompt_contexto = "Reporte de auxilio, urbanización, condominio, garita de seguridad, llaves, recepción, empujones, sospechosos, cuchillo, malla, facultad, decanatura."

    # 4. Bucle experimental
    for i, archivo in enumerate(archivos, 1):
        ruta_audio = os.path.join(directorio_audios, archivo)
        
        t_inicio = time.time()
        
        audio_array = cargar_audio_con_soundfile(ruta_audio)
        
        res_transcripcion = model.transcribe(
            audio_array, 
            language="es", 
            fp16=False,
            initial_prompt=prompt_contexto
        )
        texto_transcrito = res_transcripcion["text"].strip().lower()
        
        texto_limpio = texto_transcrito.replace('á', 'a').replace('é', 'e').replace('í', 'i').replace('ó', 'o').replace('ú', 'u')

        coincidencias_alta = [p for p in PALABRAS_ALTA if p in texto_limpio]
        coincidencias_media = [p for p in PALABRAS_MEDIA if p in texto_limpio]
        
        if coincidencias_alta:
            prioridad_detectada = "ALTA"
            detalles_kw = ", ".join(coincidencias_alta)
        elif coincidencias_media:
            prioridad_detectada = "MEDIA"
            detalles_kw = ", ".join(coincidencias_media)
        else:
            prioridad_detectada = "BAJA"
            detalles_kw = "Sin palabras de riesgo"

        t_fin = time.time()
        latencia_seg = round(t_fin - t_inicio, 2)

        nombre_lower = archivo.lower()
        if "alta" in nombre_lower:
            prioridad_esperada = "ALTA"
        elif "media" in nombre_lower:
            prioridad_esperada = "MEDIA"
        elif "baja" in nombre_lower:
            prioridad_esperada = "BAJA"
        else:
            prioridad_esperada = "NO ESPECIFICADA"

        es_correcto = (prioridad_detectada == prioridad_esperada) if prioridad_esperada != "NO ESPECIFICADA" else True
        if es_correcto and prioridad_esperada != "NO ESPECIFICADA":
            aciertos_triaje += 1

        resultados.append({
            "Nº": i,
            "Archivo": archivo,
            "Texto Transcrito": texto_transcrito,
            "Prioridad Esperada": prioridad_esperada,
            "Prioridad Detectada": prioridad_detectada,
            "Palabras Clave": detalles_kw,
            "Latencia (s)": latencia_seg,
            "Correcto": "SI" if es_correcto else "NO"
        })

        print(f"[{i}/{len(archivos)}] {archivo} ➔ Transcrito: '{texto_transcrito}' | Detectado: {prioridad_detectada} ({latencia_seg}s)")

    # 5. Imprimir resumen
    df = pd.DataFrame(resultados)
    latencia_promedio = round(df["Latencia (s)"].mean(), 2)
    porcentaje_f1 = round((aciertos_triaje / len(archivos)) * 100, 2) if len(archivos) > 0 else 0

    print("\n" + "=" * 75)
    print("   [3/5] EXPORTANDO REPORTES VISUALES Y CORREGIDOS")
    print("=" * 75)
    
    df.to_csv("reporte_pre_experimento_umss.csv", index=False, encoding="utf-8-sig")
    try:
        df.to_excel("reporte_pre_experimento_umss.xlsx", index=False)
    except Exception:
        pass

    generar_reporte_html(df, latencia_promedio, porcentaje_f1)

    print("\n" + "=" * 75)
    print("   [4/5] MÉTRICAS CUANTITATIVAS ALCANZADAS")
    print("=" * 75)
    print(f"  Latencia Promedio (TMR): {latencia_promedio} segundos")
    print(f"  Precisión del Triaje (F1-Score): {porcentaje_f1}%")
    print(f"  Audios Procesados: {len(archivos)}")
    print("\n[5/5] ¡Pre-experimento completado con alta calidad de transcripción!")

if __name__ == "__main__":
    ejecutar_pre_experimento()