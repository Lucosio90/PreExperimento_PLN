# Pre-Experimento: Triaje Inteligente de Audios de Auxilio (PLN + STT)



## 📌 Descripción del Proyecto
Este proyecto evalúa la viabilidad técnica de la transcripción automática de voz a texto (STT) usando **OpenAI Whisper (`small`)** y el triaje semántico de emergencias mediante **Procesamiento del Lenguaje Natural (PLN)** para notas de voz comprimidas (`.ogg`) enviadas.

## 📊 Métricas Alcanzadas
* **Precisión del Triaje (F1-Score):** 100.0%
* **Latencia Promedio (TMR):** 5.77 segundos (CPU)
* **Audios Procesados:** 10 muestras locales (Universidad y condominios o urbanizaciones)

## 🚀 Ejecución del Proyecto
1. Crear entorno e instalar dependencias:
   ```bash
   python -m venv .venv
   .\.venv\Scripts\activate
   pip install torch soundfile openai-whisper pandas openpyxl