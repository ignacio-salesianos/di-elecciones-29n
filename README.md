# 29N · Media de encuestas con lightweight-charts (Angular 19)

Seguimiento de las encuestas de las **elecciones generales del 29 de noviembre de 2026** hecho con
[TradingView Lightweight Charts™](https://github.com/tradingview/lightweight-charts) (v5) en Angular 19.

No necesita API ni claves: los datos (173 encuestas del 4 de septiembre al 25 de noviembre) van
incluidos en el proyecto.

## Cómo arrancarlo
```bash
npm install
npm start
```
y abrir `http://localhost:4200`.

## Qué se ve

Una sola gráfica de lightweight-charts con **4 paneles** que comparten eje de tiempo y cursor:

| Panel | Series de lightweight-charts | Qué muestra |
|---|---|---|
| Intención de voto | `LineSeries` (media) + `BarSeries` (rango) + `createPriceLine` + `createSeriesMarkers` | Media de encuestas de PP, PSOE, Vox y Sumar; mínimo–máximo de las encuestas de cada día; resultado de 2023 como línea de referencia; momentos clave (adelanto, campaña, veto a encuestas, 29N) |
| Ventaja PP − PSOE | `BaselineSeries` (base 0) + `HistogramSeries` | Azul si va por delante el PP, rojo si el PSOE; barras = ventaja media de las encuestas de ese día |
| Escaños por bloques | `BaselineSeries` (base 176) + `LineSeries` | PP + Vox frente a la mayoría absoluta (verde por encima, naranja por debajo) y PSOE + Sumar |
| Encuestas al día | `HistogramSeries` | Cuántas encuestas se publicaron cada día (como el "volumen" de un gráfico de bolsa) |

Cada panel lleva su título con `createTextWatermark`. Se puede hacer zoom con la rueda, arrastrar,
y cambiar el tamaño de los paneles arrastrando la línea que los separa.

Alrededor de la gráfica (Angular):
- **Tarjetas** de cada partido que siguen al cursor (`subscribeCrosshairMove`): media, cambio en 30 días,
  resultado de 2023 y escaños. Pinchando en una se oculta/muestra el partido.
- **Controles**: periodo (todo / desde el adelanto / último mes / campaña), días de la media, una encuesta
  por encuestadora, incluir sondeos de partidos, rango diario, resultado 2023 y **destacar una encuestadora**
  (sus encuestas aparecen como línea discontinua con puntos).
- **¿Hacia dónde tira cada encuestadora?**: ventaja PP − PSOE de cada empresa comparada con la media de
  esos mismos días ("house effect").
- Cuenta atrás hasta el 29N.

## Cómo se calcula la media
- Para cada día, encuestas de los últimos N días (10 por defecto), por fecha de fin del trabajo de campo.
- **Una por encuestadora** (su más reciente): si no, los *tracking* diarios (40dB, SW Demoscopia…)
  pesarían mucho más que el resto.
- Peso por **tamaño de muestra** (raíz cuadrada, tope en 5.000) y por **antigüedad**.
- Los sondeos encargados por **partidos** (PSOE, PP, Vox) quedan fuera salvo que se marquen.

## Código
```
src/app/
├── data/
│   ├── polls.data.ts      ← las 173 encuestas (CSV copiado de Wikipedia, sin tocar los números)
│   ├── election.ts        ← partidos, colores, resultado 2023, mayoría, fechas clave
│   └── poll-math.ts       ← media de encuestas, rangos diarios, sesgo de encuestadoras (funciones puras)
├── tracker.store.ts       ← estado con signals: opciones + datos derivados (computed)
├── chart/
│   ├── tracker-chart.component.ts  ← envoltorio de lightweight-charts (crea la gráfica y la actualiza con effect)
│   └── chart-format.ts             ← fechas en español y colores con transparencia
└── app.component.*        ← cabecera, tarjetas, controles y tabla de sesgos
```

## Fuentes
- Encuestas: tabla de intención de voto de
  [Wikipedia · Opinion polling for the 2026 Spanish general election](https://en.wikipedia.org/wiki/Opinion_polling_for_the_2026_Spanish_general_election)
  (consultada el 27/11/2026). "Sumar" es la columna *FA* de esa tabla.
- Resultado de 2023: Ministerio del Interior.
- Fechas de la convocatoria: [La Moncloa](https://www.lamoncloa.gob.es/serviciosdeprensa/notasprensa/interior/paginas/guia-dudas-elecciones-generales-29n.aspx)
  y [Wikipedia](https://es.wikipedia.org/wiki/Elecciones_generales_de_Espa%C3%B1a_de_2026).

Limitaciones: los datos empiezan el 4 de septiembre de 2026 (no se pudo extraer el resto de la tabla) y solo
incluyen los cuatro partidos principales; los escaños de PSOE + Sumar no cuentan a sus socios.
