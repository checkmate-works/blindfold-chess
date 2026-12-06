const content = `# Movimiento del Rey

## Reglas de movimiento

El Rey solo puede moverse **una casilla a la vez, en vertical, horizontal o diagonal.** Aunque esto es evidente en un tablero físico, en el ajedrez a ciegas, calcular las jugadas legales usando las casillas de origen y destino puede aportar certeza.

Un Rey puede moverse de una casilla $(file_1, rank_1)$ a otra casilla $(file_2, rank_2)$ solo si se cumple la siguiente condición:

$$
\\max(|file_1 - file_2|, |rank_1 - rank_2|) = 1
$$

Esto significa que si el **máximo de las diferencias absolutas en columna y fila es 1**, se trata de una jugada legal. Las siguientes expresiones representan los 8 movimientos posibles del Rey:

| Movimiento | Cambio de coordenadas |
| --- | --- |
| **Movimiento horizontal** | $(1, 0)$ |
| **Movimiento vertical** | $(0, 1)$ |
| **Movimiento diagonal** | $(1, 1)$ |

Como las explicaciones matemáticas por sí solas pueden ser difíciles de entender, veamos algunos ejemplos prácticos.

![demo:learn-king]()

## Ejemplos

### e4 → e5 (Vertical)

| Elemento | Detalle |
| --- | --- |
| Posición inicial | e4 = $(5, 4)$ |
| Posición destino | e5 = $(5, 5)$ |
| Diferencia de columna | $\\vert 5 - 5\\vert  = 0$ |
| Diferencia de fila | $\\vert 4 - 5\\vert  = 1$ |
| Valor máximo | $\\max(0, 1) = 1$ |
| Resultado | ![icon:correct]() Jugada legal |

### d3 → e4 (Diagonal)

| Elemento | Detalle |
| --- | --- |
| Posición inicial | d3 = $(4, 3)$ |
| Posición destino | e4 = $(5, 4)$ |
| Diferencia de columna | $\\vert 4 - 5\\vert  = 1$ |
| Diferencia de fila | $\\vert 3 - 4\\vert  = 1$ |
| Valor máximo | $\\max(1, 1) = 1$ |
| Resultado | ![icon:correct]() Jugada legal |

### c2 → e4 (Inválido)

| Elemento | Detalle |
| --- | --- |
| Posición inicial | c2 = $(3, 2)$ |
| Posición destino | e4 = $(5, 4)$ |
| Diferencia de columna | $\\vert 3 - 5\\vert  = 2$ |
| Diferencia de fila | $\\vert 2 - 4\\vert  = 2$ |
| Valor máximo | $\\max(2, 2) = 2$ |
| Resultado | ![icon:incorrect]() Jugada ilegal |
`;

export default content;
