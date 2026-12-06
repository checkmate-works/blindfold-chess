const content = `# Rook's Movement

## Rules of Movement

The Rook is a piece that can move **only in straight lines**.

A Rook can move from a square $(file_1, rank_1)$ to another square $(file_2, rank_2)$ only if the following condition is met:

$$
file_1 = file_2 \text{ or } rank_1 = rank_2
$$

This means it can move either **vertically (up or down) on the same file**, or **horizontally (left or right) on the same rank**.

![demo:learn-rook]()

## Examples

### a1 → a8 (Vertical - Valid)

| Item | Details |
| --- | --- |
| Start Position | a1 = $(1, 1)$ |
| Target Position | a8 = $(1, 8)$ |
| File difference | $\\vert 1 - 1\\vert  = 0$ (same file) |
| Rank difference | $\\vert 1 - 8\\vert  = 7$ (different rank) |
| Result | ![icon:correct]() Legal Move |

### d4 → h4 (Horizontal - Valid)

| Item | Details |
| --- | --- |
| Start Position | d4 = $(4, 4)$ |
| Target Position | h4 = $(8, 4)$ |
| File difference | $\\vert 4 - 8\\vert  = 4$ (different file) |
| Rank difference | $\\vert 4 - 4\\vert  = 0$ (same rank) |
| Result | ![icon:correct]() Legal Move |

### c3 → f6 (Invalid)

| Item | Details |
| --- | --- |
| Start Position | c3 = $(3, 3)$ |
| Target Position | f6 = $(6, 6)$ |
| File difference | $\\vert 3 - 6\\vert  = 3$ (different file) |
| Rank difference | $\\vert 3 - 6\\vert  = 3$ (different rank) |
| Result | ![icon:incorrect]() Illegal Move |
`;

export default content;
