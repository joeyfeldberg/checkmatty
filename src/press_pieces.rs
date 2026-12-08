//! Original Art Deco pieces for Checkmatty, painted on a 48-pixel grid.
//!
//! The beveled planes are intentionally filled without antialiasing. Enlarging
//! the grid with nearest-neighbor sampling keeps even single-pixel engravings
//! legible in the terminal's image protocol.

use crate::chess::{Color as Side, Piece as PieceKind};

const GRID: usize = 48;

type Point = (i32, i32);

#[derive(Clone, Copy, PartialEq, Eq)]
enum Ink {
    Clear,
    Edge,
    Shadow,
    Face,
    Light,
    Glint,
    Inlay,
}

impl Ink {
    fn rgba(self, side: Side) -> [u8; 4] {
        let rgb = match (side, self) {
            (_, Self::Clear) => return [0, 0, 0, 0],
            (Side::White, Self::Edge) => [66, 39, 33],
            (Side::White, Self::Shadow) => [128, 77, 48],
            (Side::White, Self::Face) => [199, 144, 83],
            (Side::White, Self::Light) => [246, 215, 152],
            (Side::White, Self::Glint) => [255, 243, 195],
            (Side::White, Self::Inlay) => [150, 50, 39],
            (Side::Black, Self::Edge) => [17, 25, 32],
            (Side::Black, Self::Shadow) => [28, 43, 54],
            (Side::Black, Self::Face) => [42, 74, 86],
            (Side::Black, Self::Light) => [83, 129, 137],
            (Side::Black, Self::Glint) => [154, 195, 182],
            (Side::Black, Self::Inlay) => [190, 121, 75],
        };
        [rgb[0], rgb[1], rgb[2], 255]
    }
}

struct Sprite {
    pixels: [Ink; GRID * GRID],
}

impl Sprite {
    fn new() -> Self {
        Self {
            pixels: [Ink::Clear; GRID * GRID],
        }
    }

    fn plane(&mut self, ink: Ink, polygon: &[Point]) {
        let xmin = polygon.iter().map(|p| p.0).min().unwrap_or(0);
        let xmax = polygon.iter().map(|p| p.0).max().unwrap_or(0);
        let ymin = polygon.iter().map(|p| p.1).min().unwrap_or(0);
        let ymax = polygon.iter().map(|p| p.1).max().unwrap_or(0);
        for y in ymin..ymax {
            for x in xmin..xmax {
                if contains(polygon, x, y) {
                    self.pixels[y as usize * GRID + x as usize] = ink;
                }
            }
        }
    }

    fn outline(&mut self) {
        let original = self.pixels;
        for y in 1..GRID - 1 {
            for x in 1..GRID - 1 {
                let p = y * GRID + x;
                if original[p] != Ink::Clear
                    && [p - 1, p + 1, p - GRID, p + GRID]
                        .iter()
                        .any(|&neighbor| original[neighbor] == Ink::Clear)
                {
                    self.pixels[p] = Ink::Edge;
                }
            }
        }
    }
}

/// Even-odd point-in-polygon at a pixel's center. All vertices are inside the art grid.
fn contains(polygon: &[Point], x: i32, y: i32) -> bool {
    let px = x as f32 + 0.5;
    let py = y as f32 + 0.5;
    let mut inside = false;
    for (&(ax, ay), &(bx, by)) in polygon.iter().zip(polygon.iter().cycle().skip(1)) {
        let (ax, ay, bx, by) = (ax as f32, ay as f32, bx as f32, by as f32);
        if (ay > py) != (by > py) && px < ax + (bx - ax) * (py - ay) / (by - ay) {
            inside = !inside;
        }
    }
    inside
}

pub(crate) fn press_piece_rgba(kind: PieceKind, side: Side, size: u32) -> Vec<u8> {
    let mut sprite = Sprite::new();
    match kind {
        PieceKind::Pawn => pawn(&mut sprite),
        PieceKind::Knight => knight(&mut sprite),
        PieceKind::Bishop => bishop(&mut sprite),
        PieceKind::Rook => rook(&mut sprite),
        PieceKind::Queen => queen(&mut sprite),
        PieceKind::King => king(&mut sprite),
    }
    let half = match kind {
        PieceKind::Pawn => 13,
        PieceKind::Bishop => 14,
        PieceKind::Knight | PieceKind::Rook => 16,
        PieceKind::Queen | PieceKind::King => 17,
    };
    plinth(&mut sprite, half);
    sprite.outline();

    let size = size as usize;
    let mut out = Vec::with_capacity(size * size * 4);
    for y in 0..size {
        let row = y * GRID / size * GRID;
        for x in 0..size {
            out.extend_from_slice(&sprite.pixels[row + x * GRID / size].rgba(side));
        }
    }
    out
}

fn plinth(s: &mut Sprite, half: i32) {
    use Ink::{Edge, Face, Glint, Inlay, Light, Shadow};
    let (l, r) = (24 - half, 24 + half);
    s.plane(
        Shadow,
        &[
            (l + 6, 35),
            (r - 6, 35),
            (r - 4, 38),
            (r - 1, 39),
            (r, 42),
            (r - 2, 45),
            (l + 2, 45),
            (l, 42),
            (l + 1, 39),
            (l + 4, 38),
        ],
    );
    s.plane(Light, &[(l + 7, 36), (r - 7, 36), (r - 4, 39), (l + 4, 39)]);
    s.plane(Face, &[(l + 3, 39), (r - 3, 39), (r - 1, 42), (l + 1, 42)]);
    s.plane(Edge, &[(l + 1, 42), (r - 1, 42), (r - 2, 43), (l + 2, 43)]);
    s.plane(
        Glint,
        &[(l + 5, 38), (r - 13, 38), (r - 12, 39), (l + 4, 39)],
    );
    s.plane(Inlay, &[(l + 4, 40), (r - 4, 40), (r - 4, 41), (l + 4, 41)]);
}

fn pawn(s: &mut Sprite) {
    use Ink::{Edge, Face, Glint, Inlay, Light, Shadow};
    // Octagonal medallion above a compact, flared foot.
    s.plane(
        Shadow,
        &[(18, 25), (30, 25), (30, 31), (34, 37), (14, 37), (18, 31)],
    );
    s.plane(Light, &[(19, 27), (23, 29), (21, 34), (16, 36)]);
    s.plane(Face, &[(23, 29), (27, 29), (30, 35), (21, 35)]);
    s.plane(Edge, &[(19, 28), (29, 28), (29, 30), (19, 30)]);
    s.plane(
        Shadow,
        &[
            (20, 15),
            (28, 15),
            (33, 20),
            (33, 25),
            (28, 30),
            (20, 30),
            (15, 25),
            (15, 20),
        ],
    );
    s.plane(
        Face,
        &[
            (19, 16),
            (27, 16),
            (30, 20),
            (29, 25),
            (25, 28),
            (19, 27),
            (16, 23),
            (16, 20),
        ],
    );
    s.plane(Light, &[(20, 16), (27, 16), (30, 20), (20, 22), (16, 20)]);
    s.plane(Glint, &[(20, 16), (25, 16), (24, 18), (18, 19)]);
    s.plane(Inlay, &[(23, 21), (26, 23), (23, 26), (20, 23)]);
    s.plane(Light, &[(23, 21), (24, 22), (22, 24), (20, 23)]);
}

fn knight(s: &mut Sprite) {
    use Ink::{Edge, Face, Glint, Inlay, Light, Shadow};
    // A right-facing horse cut from slanted metal plates, with an inset mane.
    s.plane(
        Shadow,
        &[
            (12, 27),
            (12, 22),
            (16, 15),
            (18, 12),
            (17, 7),
            (23, 10),
            (26, 7),
            (29, 13),
            (34, 15),
            (34, 18),
            (40, 24),
            (38, 28),
            (33, 29),
            (27, 24),
            (24, 29),
            (27, 32),
            (32, 37),
            (13, 37),
            (16, 34),
        ],
    );
    s.plane(
        Light,
        &[
            (13, 22),
            (18, 14),
            (18, 10),
            (22, 12),
            (22, 16),
            (17, 22),
            (18, 31),
            (15, 28),
        ],
    );
    s.plane(
        Face,
        &[
            (23, 14),
            (26, 10),
            (28, 14),
            (32, 16),
            (32, 20),
            (37, 24),
            (35, 26),
            (27, 22),
            (22, 25),
            (20, 22),
        ],
    );
    s.plane(
        Light,
        &[(24, 15), (28, 14), (32, 16), (33, 19), (27, 18), (23, 19)],
    );
    s.plane(Glint, &[(25, 15), (28, 15), (28, 16), (24, 17)]);
    s.plane(Edge, &[(29, 18), (32, 18), (32, 20), (29, 20)]);
    s.plane(Glint, &[(30, 18), (31, 18), (31, 19), (30, 19)]);
    s.plane(Edge, &[(35, 23), (38, 24), (37, 25), (35, 24)]);
    s.plane(
        Face,
        &[
            (20, 25),
            (25, 24),
            (23, 29),
            (25, 33),
            (29, 36),
            (17, 36),
            (19, 32),
        ],
    );
    s.plane(Inlay, &[(24, 22), (27, 23), (23, 27), (20, 27)]);
    s.plane(Glint, &[(16, 19), (18, 17), (19, 18), (17, 20)]);
}

fn bishop(s: &mut Sprite) {
    use Ink::{Edge, Face, Glint, Inlay, Light, Shadow};
    // An oblique cleft divides the pointed mitre, with a clear tall silhouette.
    s.plane(
        Shadow,
        &[(20, 24), (28, 24), (28, 30), (33, 37), (15, 37), (20, 30)],
    );
    s.plane(Face, &[(21, 25), (25, 25), (25, 31), (28, 36), (18, 36)]);
    s.plane(Light, &[(21, 27), (24, 28), (23, 33), (19, 35)]);
    s.plane(Inlay, &[(23, 30), (26, 31), (25, 34), (22, 33)]);
    s.plane(
        Shadow,
        &[
            (24, 7),
            (28, 11),
            (27, 15),
            (30, 13),
            (34, 19),
            (32, 24),
            (29, 27),
            (19, 27),
            (14, 23),
            (14, 19),
            (19, 12),
        ],
    );
    s.plane(
        Face,
        &[
            (24, 9),
            (27, 12),
            (26, 18),
            (30, 15),
            (32, 19),
            (30, 23),
            (26, 25),
            (20, 25),
            (16, 22),
            (16, 19),
            (20, 13),
        ],
    );
    s.plane(
        Light,
        &[(24, 9), (25, 12), (22, 19), (16, 22), (16, 19), (20, 13)],
    );
    s.plane(Glint, &[(23, 10), (24, 12), (20, 17), (19, 17)]);
    s.plane(Edge, &[(28, 12), (30, 14), (24, 22), (22, 21)]);
    s.plane(Inlay, &[(27, 17), (28, 18), (24, 23), (23, 22)]);
}

fn rook(s: &mut Sprite) {
    use Ink::{Edge, Face, Glint, Inlay, Light, Shadow};
    // Three crenellations in force perspective. The dark third face is the
    // tower's volume, and the arrow slit keeps the turret legible when reduced.
    s.plane(
        Shadow,
        &[
            (10, 13),
            (16, 11),
            (19, 12),
            (19, 16),
            (21, 15),
            (21, 10),
            (28, 10),
            (30, 11),
            (30, 15),
            (32, 15),
            (32, 11),
            (37, 12),
            (39, 15),
            (39, 21),
            (33, 25),
            (32, 33),
            (35, 37),
            (12, 37),
            (15, 33),
            (15, 25),
            (10, 22),
        ],
    );
    s.plane(
        Face,
        &[
            (11, 15),
            (17, 14),
            (17, 18),
            (22, 17),
            (22, 13),
            (28, 13),
            (28, 17),
            (33, 17),
            (33, 14),
            (35, 14),
            (35, 21),
            (29, 23),
            (28, 33),
            (31, 36),
            (14, 36),
            (17, 33),
            (17, 24),
            (11, 21),
        ],
    );
    s.plane(Light, &[(12, 14), (16, 12), (18, 13), (16, 15), (11, 16)]);
    s.plane(Light, &[(22, 11), (27, 11), (29, 12), (27, 14), (22, 14)]);
    s.plane(Light, &[(33, 12), (36, 13), (37, 15), (33, 15)]);
    s.plane(
        Light,
        &[
            (12, 19),
            (29, 19),
            (35, 18),
            (35, 20),
            (28, 22),
            (15, 22),
            (11, 21),
        ],
    );
    s.plane(Light, &[(17, 24), (21, 25), (20, 33), (16, 35), (18, 32)]);
    s.plane(Edge, &[(24, 25), (27, 26), (27, 31), (23, 31), (23, 27)]);
    s.plane(Inlay, &[(24, 26), (25, 26), (25, 31), (24, 31)]);
    s.plane(Glint, &[(13, 20), (21, 20), (21, 21), (14, 21)]);
}

fn queen(s: &mut Sprite) {
    use Ink::{Edge, Face, Glint, Inlay, Light, Shadow};
    // Five-point fan crown and a tapered, gem-set dress.
    s.plane(
        Shadow,
        &[(18, 22), (30, 22), (29, 28), (34, 37), (14, 37), (19, 28)],
    );
    s.plane(
        Face,
        &[(20, 23), (26, 24), (26, 29), (30, 36), (18, 36), (21, 30)],
    );
    s.plane(Light, &[(20, 24), (24, 24), (23, 31), (18, 35), (21, 29)]);
    s.plane(
        Shadow,
        &[
            (7, 12),
            (10, 11),
            (15, 19),
            (14, 8),
            (18, 7),
            (22, 17),
            (21, 6),
            (24, 4),
            (27, 6),
            (26, 17),
            (30, 7),
            (34, 8),
            (33, 19),
            (38, 11),
            (41, 12),
            (35, 24),
            (30, 27),
            (18, 27),
            (13, 24),
        ],
    );
    s.plane(
        Face,
        &[
            (9, 13),
            (16, 21),
            (16, 9),
            (21, 20),
            (24, 8),
            (26, 20),
            (32, 9),
            (32, 21),
            (39, 13),
            (33, 24),
            (18, 25),
            (14, 23),
        ],
    );
    s.plane(
        Light,
        &[
            (10, 14),
            (18, 22),
            (16, 10),
            (22, 22),
            (24, 7),
            (25, 23),
            (19, 25),
            (15, 23),
        ],
    );
    s.plane(Glint, &[(23, 6), (24, 5), (25, 6), (24, 9)]);
    s.plane(Glint, &[(16, 9), (17, 9), (18, 13), (17, 12)]);
    s.plane(
        Edge,
        &[
            (14, 22),
            (19, 23),
            (31, 23),
            (36, 21),
            (34, 25),
            (29, 26),
            (19, 26),
            (16, 25),
        ],
    );
    s.plane(Inlay, &[(24, 21), (28, 24), (24, 29), (20, 25)]);
    s.plane(Light, &[(24, 22), (26, 24), (24, 26), (22, 24)]);
}

fn king(s: &mut Sprite) {
    use Ink::{Edge, Face, Glint, Inlay, Light, Shadow};
    // A stepped cross crest, broad shoulders, and an engraved shield.
    s.plane(
        Shadow,
        &[
            (21, 3),
            (27, 3),
            (28, 5),
            (28, 8),
            (33, 8),
            (33, 13),
            (29, 14),
            (28, 18),
            (30, 20),
            (34, 20),
            (38, 24),
            (34, 29),
            (30, 30),
            (32, 34),
            (36, 37),
            (12, 37),
            (16, 34),
            (18, 30),
            (14, 29),
            (10, 24),
            (14, 20),
            (18, 20),
            (20, 18),
            (20, 14),
            (15, 13),
            (15, 8),
            (20, 8),
            (20, 5),
        ],
    );
    s.plane(
        Face,
        &[
            (22, 4),
            (26, 4),
            (26, 9),
            (31, 9),
            (31, 12),
            (26, 12),
            (26, 19),
            (29, 21),
            (33, 21),
            (36, 24),
            (32, 27),
            (28, 28),
            (29, 33),
            (33, 36),
            (15, 36),
            (19, 33),
            (20, 29),
            (15, 28),
            (12, 24),
            (15, 21),
            (19, 21),
            (22, 18),
            (22, 12),
            (16, 12),
            (16, 9),
            (22, 9),
        ],
    );
    s.plane(
        Light,
        &[
            (22, 4),
            (24, 4),
            (24, 10),
            (30, 10),
            (30, 11),
            (23, 11),
            (23, 18),
            (21, 19),
            (22, 11),
            (16, 11),
            (16, 9),
            (22, 9),
        ],
    );
    s.plane(Light, &[(15, 21), (20, 21), (22, 23), (19, 26), (13, 24)]);
    s.plane(Light, &[(19, 29), (23, 29), (23, 32), (18, 35), (17, 35)]);
    s.plane(
        Edge,
        &[(24, 20), (29, 24), (27, 30), (24, 33), (21, 30), (19, 24)],
    );
    s.plane(
        Inlay,
        &[(24, 22), (28, 24), (26, 29), (24, 31), (22, 29), (20, 24)],
    );
    s.plane(Light, &[(23, 23), (25, 23), (25, 28), (24, 29), (23, 28)]);
    s.plane(Glint, &[(22, 4), (24, 4), (24, 5), (22, 5)]);
}
