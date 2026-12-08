//! Nocturne's pieces are pixel-scale instruments from a moonlit observatory.
use crate::chess::{Color as Side, Piece as PieceKind};

pub(super) const BOARD: super::BoardPalette = super::BoardPalette {
    light: 0x4e607b,
    dark: 0x19283f,
    selected: [0x6b7c9c, 0x345071],
    check: [0x805778, 0x593552],
    accent: 0xebcf8a,
    frame: 0x59748c,
};

const GRID: usize = 48;
type Point = (i32, i32);

#[derive(Clone, Copy, PartialEq, Eq)]
#[repr(usize)]
enum Ink {
    Clear,
    Rim,
    Shade,
    Plane,
    Light,
    Glint,
    Brass,
}

use Ink::{Brass, Clear, Glint, Light, Plane, Rim, Shade};

const MOONSTONE: [u32; 7] = [
    0x000000, 0x213448, 0x62788f, 0xa1bbcb, 0xd3e7e5, 0xf5fff1, 0xd8a969,
];
const OBSIDIAN: [u32; 7] = [
    0x000000, 0x15132b, 0x30263f, 0x584271, 0x987abc, 0xd8bdf5, 0xe2a95e,
];

struct Tile([Ink; GRID * GRID]);

impl Tile {
    fn polygon(&mut self, color: Ink, points: &[Point]) {
        let left = points.iter().map(|&(x, _)| x).min().unwrap_or(0);
        let right = points.iter().map(|&(x, _)| x).max().unwrap_or(0);
        let top = points.iter().map(|&(_, y)| y).min().unwrap_or(0);
        let bottom = points.iter().map(|&(_, y)| y).max().unwrap_or(0);
        for y in top..bottom {
            for x in left..right {
                let px = f64::from(x) + 0.5;
                let py = f64::from(y) + 0.5;
                let mut inside = false;
                for (&(ax, ay), &(bx, by)) in points.iter().zip(points.iter().cycle().skip(1)) {
                    let (ax, ay, bx, by) =
                        (f64::from(ax), f64::from(ay), f64::from(bx), f64::from(by));
                    if (ay > py) != (by > py) && px < ax + (py - ay) * (bx - ax) / (by - ay) {
                        inside = !inside;
                    }
                }
                if inside {
                    self.mark(color, x, y);
                }
            }
        }
    }

    fn mark(&mut self, color: Ink, x: i32, y: i32) {
        self.0[y as usize * GRID + x as usize] = color;
    }

    fn bar(&mut self, color: Ink, x: i32, y: i32, width: i32, height: i32) {
        for row in y..y + height {
            for column in x..x + width {
                self.mark(color, column, row);
            }
        }
    }

    fn disk(&mut self, color: Ink, x: i32, y: i32, radius: i32) {
        for row in y - radius..y + radius {
            for column in x - radius..x + radius {
                let dx = 2 * (column - x) + 1;
                let dy = 2 * (row - y) + 1;
                if dx * dx + dy * dy <= (2 * radius).pow(2) {
                    self.mark(color, column, row);
                }
            }
        }
    }

    fn outline(&mut self) {
        let shape = self.0;
        for y in 1..GRID - 1 {
            for x in 1..GRID - 1 {
                let index = y * GRID + x;
                let neighbors = [index - 1, index + 1, index - GRID, index + GRID];
                if shape[index] == Clear && neighbors.iter().any(|&at| shape[at] != Clear) {
                    self.0[index] = Rim;
                }
            }
        }
    }

    fn pedestal(&mut self, half: i32) {
        let (l, r) = (24 - half, 24 + half);
        self.polygon(
            Shade,
            &[
                (l + 5, 36),
                (r - 5, 36),
                (r, 41),
                (r - 2, 44),
                (l + 2, 44),
                (l, 41),
            ],
        );
        self.polygon(Plane, &[(l + 5, 37), (r - 5, 37), (r - 2, 41), (l + 2, 41)]);
        self.bar(Light, l + 3, 40, half * 2 - 6, 1);
        self.bar(Glint, l + 5, 39, 7, 1);
        self.bar(Brass, 21, 42, 6, 1);
    }
}

pub(super) fn piece_rgba(kind: PieceKind, side: Side, size: u32) -> Vec<u8> {
    let mut tile = Tile([Clear; GRID * GRID]);
    let width = match kind {
        PieceKind::Pawn => {
            pawn(&mut tile);
            11
        }
        PieceKind::Knight => {
            knight(&mut tile);
            15
        }
        PieceKind::Bishop => {
            bishop(&mut tile);
            13
        }
        PieceKind::Rook => {
            rook(&mut tile);
            14
        }
        PieceKind::Queen => {
            queen(&mut tile);
            16
        }
        PieceKind::King => {
            king(&mut tile);
            16
        }
    };
    tile.pedestal(width);
    tile.outline();

    let colors = match side {
        Side::White => MOONSTONE,
        Side::Black => OBSIDIAN,
    };
    let size = size as usize;
    let mut rgba = Vec::with_capacity(size * size * 4);
    for y in 0..size {
        for x in 0..size {
            let ink = tile.0[y * GRID / size * GRID + x * GRID / size];
            let rgb = colors[ink as usize];
            rgba.extend_from_slice(&[
                (rgb >> 16) as u8,
                (rgb >> 8) as u8,
                rgb as u8,
                if ink == Clear { 0 } else { 255 },
            ]);
        }
    }
    rgba
}

fn pawn(t: &mut Tile) {
    t.polygon(
        Plane,
        &[(21, 23), (27, 23), (27, 30), (32, 37), (16, 37), (21, 30)],
    );
    t.polygon(
        Light,
        &[(21, 25), (24, 25), (23, 31), (19, 36), (17, 36), (21, 30)],
    );
    t.polygon(
        Shade,
        &[(25, 26), (27, 26), (27, 30), (31, 36), (24, 36), (25, 30)],
    );
    t.disk(Shade, 24, 18, 8);
    t.disk(Light, 23, 17, 7);
    t.disk(Plane, 26, 17, 5);
    t.polygon(Brass, &[(27, 20), (30, 17), (28, 23), (23, 24)]);
    t.mark(Glint, 20, 15);
    t.mark(Glint, 21, 14);
}

fn knight(t: &mut Tile) {
    t.polygon(
        Shade,
        &[
            (12, 36),
            (12, 24),
            (15, 17),
            (20, 12),
            (18, 6),
            (25, 10),
            (28, 5),
            (30, 13),
            (34, 16),
            (35, 20),
            (40, 24),
            (38, 30),
            (32, 31),
            (27, 27),
            (24, 28),
            (25, 31),
            (32, 36),
        ],
    );
    t.polygon(
        Plane,
        &[
            (15, 32),
            (15, 25),
            (19, 18),
            (25, 14),
            (28, 13),
            (33, 17),
            (36, 23),
            (39, 25),
            (37, 29),
            (33, 29),
            (28, 25),
            (24, 25),
            (21, 29),
            (25, 35),
            (17, 36),
        ],
    );
    t.polygon(
        Light,
        &[
            (14, 29),
            (15, 23),
            (19, 18),
            (23, 15),
            (28, 13),
            (27, 17),
            (22, 20),
            (19, 25),
            (18, 32),
            (16, 34),
        ],
    );
    t.polygon(Brass, &[(28, 23), (35, 25), (37, 24), (36, 27), (32, 27)]);
    t.bar(Rim, 29, 18, 4, 2);
    t.mark(Glint, 30, 18);
    t.polygon(Glint, &[(17, 23), (21, 18), (24, 17), (21, 20), (19, 23)]);
}

fn bishop(t: &mut Tile) {
    t.polygon(
        Shade,
        &[
            (24, 5),
            (30, 12),
            (33, 18),
            (33, 24),
            (29, 27),
            (27, 28),
            (29, 33),
            (34, 37),
            (14, 37),
            (19, 33),
            (21, 29),
            (15, 24),
            (15, 18),
            (19, 11),
        ],
    );
    t.polygon(
        Light,
        &[
            (24, 7),
            (19, 13),
            (16, 19),
            (17, 23),
            (22, 26),
            (24, 24),
            (22, 18),
        ],
    );
    t.polygon(
        Plane,
        &[(24, 7), (31, 17), (31, 22), (27, 26), (24, 24), (22, 18)],
    );
    t.polygon(
        Plane,
        &[(21, 28), (27, 28), (28, 34), (31, 36), (17, 36), (21, 32)],
    );
    t.polygon(Rim, &[(30, 12), (32, 15), (23, 23), (22, 20)]);
    t.polygon(Brass, &[(30, 14), (31, 15), (24, 22), (23, 21)]);
    t.polygon(Glint, &[(20, 12), (23, 9), (22, 13), (18, 17)]);
}

fn rook(t: &mut Tile) {
    t.polygon(
        Shade,
        &[
            (9, 10),
            (16, 10),
            (16, 15),
            (20, 15),
            (20, 10),
            (28, 10),
            (28, 15),
            (32, 15),
            (32, 10),
            (39, 10),
            (39, 20),
            (33, 24),
            (32, 31),
            (35, 37),
            (13, 37),
            (16, 31),
            (15, 24),
            (9, 20),
        ],
    );
    t.polygon(
        Plane,
        &[
            (11, 17),
            (37, 17),
            (37, 20),
            (31, 23),
            (30, 31),
            (32, 35),
            (16, 35),
            (18, 31),
            (17, 23),
            (11, 20),
        ],
    );
    t.bar(Light, 11, 12, 3, 7);
    t.bar(Light, 21, 12, 3, 7);
    t.bar(Light, 33, 12, 2, 7);
    t.bar(Glint, 12, 19, 16, 1);
    t.polygon(Rim, &[(20, 35), (20, 27), (24, 22), (28, 27), (28, 35)]);
    t.polygon(Light, &[(22, 34), (22, 28), (24, 25), (26, 28), (26, 34)]);
    t.bar(Brass, 23, 30, 2, 3);
}

fn queen(t: &mut Tile) {
    t.polygon(
        Shade,
        &[
            (8, 14),
            (17, 19),
            (24, 9),
            (31, 19),
            (40, 14),
            (35, 24),
            (30, 28),
            (28, 32),
            (34, 37),
            (14, 37),
            (20, 32),
            (18, 27),
            (13, 24),
        ],
    );
    t.polygon(
        Plane,
        &[
            (12, 17),
            (19, 23),
            (24, 13),
            (30, 23),
            (36, 18),
            (33, 24),
            (28, 28),
            (26, 33),
            (30, 36),
            (18, 36),
            (22, 33),
            (20, 28),
            (15, 24),
        ],
    );
    t.polygon(
        Light,
        &[(12, 17), (19, 21), (24, 12), (24, 21), (20, 25), (16, 22)],
    );
    t.polygon(Light, &[(22, 28), (24, 30), (24, 34), (19, 36)]);
    t.disk(Light, 24, 8, 4);
    t.disk(Plane, 10, 14, 3);
    t.disk(Plane, 38, 14, 3);
    t.disk(Brass, 24, 24, 3);
    t.mark(Glint, 22, 6);
    t.mark(Glint, 23, 6);
    t.mark(Glint, 9, 12);
    t.mark(Glint, 37, 12);
}

fn king(t: &mut Tile) {
    t.polygon(
        Shade,
        &[
            (21, 3),
            (27, 3),
            (27, 9),
            (34, 9),
            (34, 14),
            (27, 14),
            (27, 18),
            (34, 21),
            (37, 27),
            (33, 32),
            (32, 37),
            (16, 37),
            (15, 32),
            (11, 27),
            (14, 21),
            (21, 18),
            (21, 14),
            (14, 14),
            (14, 9),
            (21, 9),
        ],
    );
    t.polygon(
        Plane,
        &[
            (22, 4),
            (26, 4),
            (26, 10),
            (32, 10),
            (32, 13),
            (26, 13),
            (26, 19),
            (33, 22),
            (35, 27),
            (31, 31),
            (30, 36),
            (18, 36),
            (17, 31),
            (13, 27),
            (15, 22),
            (22, 19),
            (22, 13),
            (16, 13),
            (16, 10),
            (22, 10),
        ],
    );
    t.bar(Light, 22, 5, 2, 15);
    t.bar(Light, 16, 10, 15, 1);
    t.polygon(
        Light,
        &[
            (16, 22),
            (21, 20),
            (20, 23),
            (16, 27),
            (19, 31),
            (18, 33),
            (13, 27),
        ],
    );
    t.disk(Rim, 24, 27, 6);
    t.disk(Plane, 24, 27, 5);
    t.polygon(Brass, &[(24, 22), (27, 27), (24, 32), (21, 27)]);
    t.mark(Glint, 23, 26);
    t.mark(Glint, 22, 5);
}
