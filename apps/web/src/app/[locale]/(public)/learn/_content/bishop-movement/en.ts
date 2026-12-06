const content = `# Bishop's Movement

## Rules of Movement

A Bishop can move from a square $(file_1, rank_1)$ to another square $(file_2, rank_2)$ only if the following condition is met:

$$
|file_1 - file_2| = |rank_1 - rank_2|
$$

This means that a move is legal only if the **absolute difference in file and rank is equal**. Let's look at some examples.

![demo:learn-bishop]()

## Examples

### a6 → f1

| Item | Details |
| --- | --- |
| Start Position | a6 = $(1, 6)$ |
| Target Position | f1 = $(6, 1)$ |
| File difference | $\\vert 1 - 6\\vert  = 5$ |
| Rank difference | $\\vert 6 - 1\\vert  = 5$ |
| Result | ![icon:correct]() Legal Move ( both differences are 5 and equal) |

### c3 → e5

| Item | Details |
| --- | --- |
| Start Position | c3 = $(3, 3)$ |
| Target Position | e5 = $(5, 5)$ |
| File difference | $\\vert 3 - 5\\vert  = 2$ |
| Rank difference | $\\vert 3 - 5\\vert  = 2$ |
| Result | ![icon:correct]() Legal Move |

### b2 → e4 (Invalid)

| Item | Details |
| --- | --- |
| Start Position | b2 = $(2, 2)$ |
| Target Position | e4 = $(5, 4)$ |
| File difference | $\\vert 2 - 5\\vert  = 3$ |
| Rank difference | $\\vert 2 - 4\\vert  = 2$ |
| Result | ![icon:incorrect]() Illegal Move |

## Other Special Notes

-   Always stays on squares of the same color.
-   Can control up to 13 squares from the center.
`;

export default content;
