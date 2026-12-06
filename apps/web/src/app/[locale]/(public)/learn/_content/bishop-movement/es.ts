const content = `# Movimiento del alfil

## Reglas de movimiento

Un alfil puede moverse desde una casilla $(file_1, rank_1)$ a otra casilla $(file_2, rank_2)$ solo si se cumple la siguiente condición:

$$
|file_1 - file_2| = |rank_1 - rank_2|
$$

Esto significa que una jugada es legal solo si la **diferencia absoluta en columna y fila es igual**. Veamos algunos ejemplos.

![demo:learn-bishop]()

## Ejemplos

### a6 → f1

| Elemento | Detalle |
| --- | --- |
| Posición inicial | a6 = $(1, 6)$ |
| Posición objetivo | f1 = $(6, 1)$ |
| Diferencia de columna | $\\vert 1 - 6\\vert  = 5$ |
| Diferencia de fila | $\\vert 6 - 1\\vert  = 5$ |
| Resultado | ![icon:correct]() Jugada legal (ambas diferencias son 5 e iguales) |

### c3 → e5

| Elemento | Detalle |
| --- | --- |
| Posición inicial | c3 = $(3, 3)$ |
| Posición objetivo | e5 = $(5, 5)$ |
| Diferencia de columna | $\\vert 3 - 5\\vert  = 2$ |
| Diferencia de fila | $\\vert 3 - 5\\vert  = 2$ |
| Resultado | ![icon:correct]() Jugada legal |

### b2 → e4 (Inválido)

| Elemento | Detalle |
| --- | --- |
| Posición inicial | b2 = $(2, 2)$ |
| Posición objetivo | e4 = $(5, 4)$ |
| Diferencia de columna | $\\vert 2 - 5\\vert  = 3$ |
| Diferencia de fila | $\\vert 2 - 4\\vert  = 2$ |
| Resultado | ![icon:incorrect]() Jugada ilegal |

## Otras notas importantes

-   Siempre permanece en casillas del mismo color.
-   Puede controlar hasta 13 casillas desde el centro.
`;

export default content;
