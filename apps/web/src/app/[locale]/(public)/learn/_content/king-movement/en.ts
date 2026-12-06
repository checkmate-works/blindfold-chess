const content = `# King's Movement

## Rules of Movement

The King can move only **one square at a time, vertically, horizontally, or diagonally.** While this is obvious on a physical board, in blindfold chess, calculating the legal
moves by using the origin and destination squares can provide certainty.

A King can move from a square $(file_1, rank_1)$ to another square $(file_2, rank_2)$ only if the following condition is met:

$$
\\max(|file_1 - file_2|, |rank_1 - rank_2|) = 1
$$

This means that if the **maximum of the absolute differences in file and rank is 1**, it is a legal move. The following expressions represent all 8 possible moves for the
King:

| Movement | Coordinate change |
| --- | --- |
| **Horizontal Movement** | $(1, 0)$ |
| **Vertical Movement** | $(0, 1)$ |
| **Diagonal Movement** | $(1, 1)$ |

Since mathematical explanations alone can be difficult to understand, let's look at some practical examples.

![demo:learn-king]()

## Examples

### e4 → e5 (Vertical)

| Item | Details |
| --- | --- |
| Start Position | e4 = $(5, 4)$ |
| Target Position | e5 = $(5, 5)$ |
| File difference | $\\vert 5 - 5\\vert  = 0$ |
| Rank difference | $\\vert 4 - 5\\vert  = 1$ |
| Maximum value | $\\max(0, 1) = 1$ |
| Result | ![icon:correct]() Legal Move |

### d3 → e4 (Diagonal)

| Item | Details |
| --- | --- |
| Start Position | d3 = $(4, 3)$ |
| Target Position | e4 = $(5, 4)$ |
| File difference | $\\vert 4 - 5\\vert  = 1$ |
| Rank difference | $\\vert 3 - 4\\vert  = 1$ |
| Maximum value | $\\max(1, 1) = 1$ |
| Result | ![icon:correct]() Legal Move |

### c2 → e4 (Invalid)

| Item | Details |
| --- | --- |
| Start Position | c2 = $(3, 2)$ |
| Target Position | e4 = $(5, 4)$ |
| File difference | $\\vert 3 - 5\\vert  = 2$ |
| Rank difference | $\\vert 2 - 4\\vert  = 2$ |
| Maximum value | $\\max(2, 2) = 2$ |
| Result | ![icon:incorrect]() Illegal Move |
`;

export default content;
