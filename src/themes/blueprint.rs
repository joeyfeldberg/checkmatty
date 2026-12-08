//! Blueprint, a drafting-table board and machine-cut enamel pixel pieces.

use crate::chess::{Color as Side, Piece as PieceKind};

pub(super) const BOARD: super::BoardPalette = super::BoardPalette {
    light: 0x547694,
    dark: 0x2c4964,
    selected: [0x698e98, 0x436c7d],
    check: [0x946b65, 0x744c56],
    accent: 0xf8ce89,
    frame: 0x234864,
};

const EDGE: usize = 48;
type Point = (i32, i32);
type Rgba = [u8; 4];

const PLATE: &[Point] = &[
    (7, 43),
    (7, 39),
    (11, 35),
    (37, 35),
    (41, 39),
    (41, 43),
    (39, 45),
    (9, 45),
];

const PAWN: &[Point] = &[
    (9, 37),
    (14, 32),
    (18, 32),
    (19, 26),
    (14, 22),
    (14, 14),
    (19, 9),
    (29, 9),
    (34, 14),
    (34, 22),
    (29, 26),
    (30, 32),
    (34, 32),
    (39, 37),
];
const KNIGHT: &[Point] = &[
    (10, 37),
    (12, 33),
    (12, 23),
    (15, 16),
    (20, 11),
    (20, 4),
    (25, 8),
    (29, 5),
    (31, 12),
    (39, 17),
    (41, 22),
    (38, 25),
    (32, 25),
    (27, 21),
    (24, 24),
    (24, 30),
    (33, 34),
    (36, 38),
];
const BISHOP: &[Point] = &[
    (10, 37),
    (17, 30),
    (20, 28),
    (15, 23),
    (13, 17),
    (24, 4),
    (29, 10),
    (24, 17),
    (26, 19),
    (31, 12),
    (35, 17),
    (33, 23),
    (28, 28),
    (31, 32),
    (38, 37),
];
const ROOK: &[Point] = &[
    (10, 38),
    (10, 34),
    (15, 29),
    (15, 19),
    (11, 16),
    (11, 7),
    (17, 7),
    (17, 12),
    (21, 12),
    (21, 7),
    (27, 7),
    (27, 12),
    (31, 12),
    (31, 7),
    (37, 7),
    (37, 16),
    (33, 19),
    (33, 29),
    (38, 34),
    (38, 38),
];
const QUEEN: &[Point] = &[
    (9, 38),
    (15, 33),
    (19, 31),
    (18, 25),
    (12, 20),
    (7, 11),
    (10, 8),
    (13, 10),
    (19, 16),
    (21, 7),
    (24, 3),
    (27, 7),
    (29, 16),
    (35, 10),
    (38, 8),
    (41, 11),
    (36, 20),
    (30, 25),
    (29, 31),
    (33, 33),
    (39, 38),
];
const KING: &[Point] = &[
    (9, 38),
    (17, 31),
    (19, 27),
    (14, 23),
    (14, 16),
    (19, 16),
    (20, 13),
    (15, 13),
    (15, 8),
    (21, 8),
    (21, 3),
    (27, 3),
    (27, 8),
    (33, 8),
    (33, 13),
    (28, 13),
    (29, 16),
    (34, 16),
    (34, 23),
    (29, 27),
    (31, 31),
    (39, 38),
];

struct Enamel {
    edge: u32,
    bevel: u32,
    face: u32,
    facet: u32,
    rule: u32,
    pin: u32,
}

fn enamel(side: Side) -> Enamel {
    match side {
        Side::White => Enamel {
            edge: 0x142e42,
            bevel: 0xf2fcf8,
            face: 0xc5e8ec,
            facet: 0x80b4c4,
            rule: 0x32647a,
            pin: 0xd88b51,
        },
        Side::Black => Enamel {
            edge: 0x1a2031,
            bevel: 0xa0adc0,
            face: 0x504b6a,
            facet: 0x37334f,
            rule: 0x8796b5,
            pin: 0xffc477,
        },
    }
}

fn within(poly: &[Point], x: i32, y: i32) -> bool {
    // Test the pixel center with integer arithmetic so edges land on the grid.
    let (x, y) = (2 * x + 1, 2 * y + 1);
    let mut inside = false;
    for (&(x0, y0), &(x1, y1)) in poly.iter().zip(poly.iter().cycle().skip(1)) {
        let (x0, y0, x1, y1) = (2 * x0, 2 * y0, 2 * x1, 2 * y1);
        if (y0 > y) != (y1 > y) {
            let left = (x - x0) * (y1 - y0);
            let right = (x1 - x0) * (y - y0);
            if (y1 > y0 && left < right) || (y1 < y0 && left > right) {
                inside = !inside;
            }
        }
    }
    inside
}

fn rgba(rgb: u32) -> Rgba {
    [(rgb >> 16) as u8, (rgb >> 8) as u8, rgb as u8, 255]
}

struct Draft<'a> {
    pixels: &'a mut [[Rgba; EDGE]; EDGE],
}

impl Draft<'_> {
    fn line(&mut self, from: Point, to: Point, rgb: u32) {
        let (mut x, mut y) = from;
        let dx = (to.0 - x).abs();
        let dy = -(to.1 - y).abs();
        let step_x = (to.0 - x).signum();
        let step_y = (to.1 - y).signum();
        let mut error = dx + dy;
        loop {
            let pixel = &mut self.pixels[y as usize][x as usize];
            if pixel[3] != 0 {
                *pixel = rgba(rgb);
            }
            if (x, y) == to {
                break;
            }
            let twice = error * 2;
            if twice >= dy {
                error += dy;
                x += step_x;
            }
            if twice <= dx {
                error += dx;
                y += step_y;
            }
        }
    }

    fn pin(&mut self, x: i32, y: i32, rgb: u32) {
        self.line((x - 1, y), (x + 1, y), rgb);
        self.line((x, y - 1), (x, y + 1), rgb);
    }

    fn mark(&mut self, kind: PieceKind, ink: &Enamel) {
        let line = ink.rule;
        let pin = ink.pin;
        match kind {
            PieceKind::Pawn => {
                self.line((17, 17), (21, 13), line);
                self.line((21, 13), (28, 13), line);
                self.line((19, 22), (23, 24), line);
                self.pin(24, 18, pin);
                self.line((21, 29), (27, 29), line);
            }
            PieceKind::Knight => {
                self.line((17, 29), (17, 23), line);
                self.line((17, 23), (22, 17), line);
                self.line((32, 22), (37, 22), line);
                self.pin(29, 16, pin);
                self.line((14, 33), (20, 33), line);
            }
            PieceKind::Bishop => {
                self.line((19, 17), (24, 11), line);
                self.line((19, 20), (23, 23), line);
                self.pin(25, 23, pin);
                self.line((21, 30), (27, 30), line);
            }
            PieceKind::Rook => {
                self.line((14, 15), (33, 15), line);
                self.line((18, 21), (29, 21), line);
                self.line((18, 25), (18, 29), line);
                self.line((21, 25), (21, 29), line);
                self.line((24, 25), (24, 29), line);
                self.pin(29, 25, pin);
            }
            PieceKind::Queen => {
                self.line((17, 21), (24, 24), line);
                self.line((24, 24), (30, 21), line);
                self.line((24, 11), (24, 19), line);
                self.pin(24, 28, pin);
                self.line((18, 34), (29, 34), line);
            }
            PieceKind::King => {
                self.line((24, 6), (24, 14), line);
                self.line((20, 10), (28, 10), line);
                self.line((17, 20), (22, 20), line);
                self.line((26, 20), (31, 20), line);
                self.pin(24, 24, pin);
                self.line((19, 32), (28, 32), line);
            }
        }
        self.line((12, 39), (35, 39), line);
        self.line((12, 42), (24, 42), line);
        self.line((28, 42), (34, 42), pin);
    }
}

fn piece_pixels(kind: PieceKind, side: Side) -> [[Rgba; EDGE]; EDGE] {
    let shape = match kind {
        PieceKind::Pawn => PAWN,
        PieceKind::Knight => KNIGHT,
        PieceKind::Bishop => BISHOP,
        PieceKind::Rook => ROOK,
        PieceKind::Queen => QUEEN,
        PieceKind::King => KING,
    };
    let ink = enamel(side);
    let inside = |x: i32, y: i32| within(shape, x, y) || within(PLATE, x, y);
    let mut pixels = [[[0; 4]; EDGE]; EDGE];
    for (y, row) in pixels.iter_mut().enumerate() {
        for (x, pixel) in row.iter_mut().enumerate() {
            let (x, y) = (x as i32, y as i32);
            if !inside(x, y) {
                continue;
            }

            let neighbors = [(-1, 0), (0, -1), (1, 0), (0, 1)];
            let color = if neighbors.iter().any(|(dx, dy)| !inside(x + dx, y + dy)) {
                ink.edge
            } else if !inside(x - 2, y) || !inside(x, y - 2) {
                ink.bevel
            } else if !inside(x + 2, y) || !inside(x, y + 2) || x > 29 + (17 - y) / 5 {
                ink.facet
            } else {
                ink.face
            };
            *pixel = rgba(color);
        }
    }
    Draft {
        pixels: &mut pixels,
    }
    .mark(kind, &ink);
    pixels
}

pub(super) fn piece_rgba(kind: PieceKind, side: Side, size: u32) -> Vec<u8> {
    let pixels = piece_pixels(kind, side);
    let size = size as usize;
    let mut rgba = Vec::with_capacity(size * size * 4);
    for y in 0..size {
        for x in 0..size {
            rgba.extend_from_slice(&pixels[y * EDGE / size][x * EDGE / size]);
        }
    }
    rgba
}
