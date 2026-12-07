const content = `# Knight's Movement

## Rules of Movement

The Knight moves in an **L-shaped pattern**.

A Knight can move from a square $(file_1, rank_1)$ to another square $(file_2, rank_2)$ only if the following condition is met:

$$
(|file1 - file2|, |rank1 - rank2|) \\in \\{(1,2), (2,1)\\}
$$

This means the Knight must move either **two squares vertically and one square horizontally**, or **two squares horizontally and one square vertically**.

Unless restricted by the edge of the board, a Knight can move to 8 different squares from any given square.

| Coordinate change | Movement |
| --- | --- |
| **$(+2, +1)$** | 2 files right, 1 rank up |
| **$(+2, -1)$** | 2 files right, 1 rank down |
| **$(-2, +1)$** | 2 files left, 1 rank up |
| **$(-2, -1)$** | 2 files left, 1 rank down |
| **$(+1, +2)$** | 1 file right, 2 ranks up |
| **$(+1, -2)$** | 1 file right, 2 ranks down |
| **$(-1, +2)$** | 1 file left, 2 ranks up |
| **$(-1, -2)$** | 1 file left, 2 ranks down |

![demo:learn-knight]()

## Examples

### e4 → f6

| Item | Details |
| --- | --- |
| Start Position | e4 = $(5, 4)$ |
| Target Position | f6 = $(6, 6)$ |
| File difference | $\\vert 5 - 6\\vert  = 1$ |
| Rank difference | $\\vert 4 - 6\\vert  = 2$ |
| Result | ![icon:correct]() Legal Move |

### d3 → f4

| Item | Details |
| --- | --- |
| Start Position | d3 = $(4, 3)$ |
| Target Position | f4 = $(6, 4)$ |
| File difference | $\\vert 4 - 6\\vert  = 2$ |
| Rank difference | $\\vert 3 - 4\\vert  = 1$ |
| Result | ![icon:correct]() Legal Move |

### c2 → e4

| Item | Details |
| --- | --- |
| Start Position | c2 = $(3, 2)$ |
| Target Position | e4 = $(5, 4)$ |
| File difference | $\\vert 3 - 5\\vert  = 2$ |
| Rank difference | $\\vert 2 - 4\\vert  = 2$ |
| Result | ![icon:incorrect]() Illegal Move |

## Other Special Notes

- Knights can jump over other pieces.
  - For example, when moving from g1 to f3, it can move even if there are pawns or other pieces on f2 or g2.
- A Knight always lands on a square of the opposite color to its starting square.
`;

export default content;
