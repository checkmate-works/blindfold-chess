const content = `# Movimiento de la Torre

## Reglas de movimiento

La Torre es una pieza que solo puede moverse **en línea recta**.

Una Torre puede moverse de una casilla $(file_1, rank_1)$ a otra casilla $(file_2, rank_2)$ solo si se cumple la siguiente condición:

$$
file_1 = file_2 \text{ or } rank_1 = rank_2
$$

Esto significa que puede moverse **verticalmente (arriba o abajo) en la misma columna**, o **horizontalmente (izquierda o derecha) en la misma fila**.

![demo:learn-rook]()

## Ejemplos

### a1 → a8 (Vertical - Válido)

| Elemento | Detalle |
| --- | --- |
| Posición inicial | a1 = $(1, 1)$ |
| Posición destino | a8 = $(1, 8)$ |
| Diferencia de columna | $\\vert 1 - 1\\vert  = 0$ (misma columna) |
| Diferencia de fila | $\\vert 1 - 8\\vert  = 7$ (diferente fila) |
| Resultado | ![icon:correct]() Jugada legal |

### d4 → h4 (Horizontal - Válido)

| Elemento | Detalle |
| --- | --- |
| Posición inicial | d4 = $(4, 4)$ |
| Posición destino | h4 = $(8, 4)$ |
| Diferencia de columna | $\\vert 4 - 8\\vert  = 4$ (diferente columna) |
| Diferencia de fila | $\\vert 4 - 4\\vert  = 0$ (misma fila) |
| Resultado | ![icon:correct]() Jugada legal |

### c3 → f6 (Inválido)

| Elemento | Detalle |
| --- | --- |
| Posición inicial | c3 = $(3, 3)$ |
| Posición destino | f6 = $(6, 6)$ |
| Diferencia de columna | $\\vert 3 - 6\\vert  = 3$ (diferente columna) |
| Diferencia de fila | $\\vert 3 - 6\\vert  = 3$ (diferente fila) |
| Resultado | ![icon:incorrect]() Jugada ilegal |
`;

export default content;
