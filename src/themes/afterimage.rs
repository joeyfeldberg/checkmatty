//! Afterimage, a hard-light arcade set drawn on a 48-pixel grid.

use crate::chess::{Color as Side, Piece as PieceKind};

pub(super) const BOARD: super::BoardPalette = super::BoardPalette {
    light: 0x343e5d,
    dark: 0x1a2038,
    selected: [0x554f82, 0x3a365e],
    check: [0x754255, 0x542a46],
    accent: 0xffdf93,
    frame: 0x615685,
};

const EDGE: usize = 48;
type Point = (i32, i32);
type Color = [u8; 3];

struct Light {
    rim: Color,
    shade: Color,
    turn: Color,
    face: Color,
    edge: Color,
    flash: Color,
    core: Color,
}

impl Light {
    fn for_side(side: Side) -> Self {
        match side {
            Side::White => Self {
                rim: [9, 23, 43],
                shade: [23, 80, 114],
                turn: [44, 164, 194],
                face: [136, 233, 239],
                edge: [166, 255, 250],
                flash: [239, 255, 240],
                core: [253, 203, 116],
            },
            Side::Black => Self {
                rim: [34, 15, 46],
                shade: [102, 34, 105],
                turn: [173, 53, 136],
                face: [230, 87, 158],
                edge: [255, 143, 197],
                flash: [255, 207, 224],
                core: [250, 161, 98],
            },
        }
    }
}

struct Sprite {
    pixels: [[u8; 4]; EDGE * EDGE],
}

impl Sprite {
    fn draw(kind: PieceKind, light: &Light) -> Self {
        let body = silhouette(kind);
        let mut sprite = Self {
            pixels: [[0; 4]; EDGE * EDGE],
        };
        for y in 0..EDGE as i32 {
            for x in 0..EDGE as i32 {
                let occupied = |x, y| contains(body, x, y) || contains(BASE, x, y);
                if !occupied(x, y) {
                    continue;
                }
                let color = if !occupied(x - 1, y) || !occupied(x, y - 1) {
                    if y > 36 && x > 20 {
                        light.rim
                    } else {
                        light.edge
                    }
                } else if !occupied(x + 1, y) || !occupied(x, y + 1) {
                    light.rim
                } else if x + y / 5 > 32 {
                    light.shade
                } else if x + y / 6 > 25 {
                    light.turn
                } else {
                    light.face
                };
                sprite.put(x, y, color);
            }
        }
        // A chassis edge grounds all six bodies. Its lit track breaks at the center.
        sprite.paint(&[(11, 38), (36, 38), (38, 40), (9, 40)], light.shade);
        sprite.paint(&[(9, 40), (38, 40), (39, 42), (8, 42)], light.turn);
        sprite.paint(&[(10, 40), (22, 40), (21, 41), (9, 41)], light.flash);
        sprite.paint(&[(25, 40), (36, 40), (37, 41), (26, 41)], light.edge);
        sprite.paint(&[(9, 43), (37, 43), (36, 44), (10, 44)], light.rim);
        sprite.detail(kind, light);
        sprite
    }

    fn detail(&mut self, kind: PieceKind, p: &Light) {
        match kind {
            PieceKind::Pawn => {
                self.paint(
                    &[(16, 22), (21, 17), (27, 17), (31, 22), (27, 27), (21, 27)],
                    p.shade,
                );
                self.paint(&[(20, 22), (24, 18), (28, 22), (24, 25)], p.flash);
                self.paint(&[(20, 29), (27, 29), (27, 30), (20, 30)], p.edge);
            }
            PieceKind::Knight => {
                self.paint(
                    &[(13, 14), (18, 10), (24, 9), (21, 13), (16, 17), (11, 26)],
                    p.flash,
                );
                self.paint(&[(20, 17), (25, 12), (32, 14), (32, 20), (24, 20)], p.shade);
                self.paint(&[(26, 15), (31, 16), (28, 18), (25, 18)], p.core);
                self.paint(&[(32, 23), (38, 25), (38, 27), (34, 27)], p.rim);
                self.paint(&[(19, 23), (23, 22), (17, 34), (13, 35)], p.turn);
            }
            PieceKind::Bishop => {
                self.paint(&[(20, 12), (23, 8), (25, 11), (17, 22), (16, 18)], p.flash);
                self.paint(&[(30, 12), (33, 16), (19, 26), (16, 22)], p.rim);
                self.paint(&[(32, 16), (33, 17), (21, 26), (20, 25)], p.core);
                self.paint(&[(19, 29), (28, 29), (28, 31), (19, 31)], p.flash);
            }
            PieceKind::Rook => {
                self.paint(&[(13, 18), (34, 18), (34, 20), (13, 20)], p.shade);
                self.paint(&[(15, 18), (27, 18), (27, 19), (15, 19)], p.flash);
                self.paint(&[(19, 35), (19, 28), (23, 24), (27, 28), (27, 35)], p.rim);
                self.paint(&[(22, 27), (25, 29), (25, 35), (22, 35)], p.core);
            }
            PieceKind::Queen => {
                self.paint(
                    &[(13, 18), (17, 21), (28, 21), (34, 17), (31, 23), (16, 23)],
                    p.flash,
                );
                self.paint(&[(17, 24), (30, 24), (29, 27), (18, 27)], p.shade);
                self.paint(&[(20, 16), (24, 10), (28, 16), (24, 20)], p.rim);
                self.paint(&[(22, 16), (24, 13), (26, 16), (24, 18)], p.core);
                self.paint(&[(18, 32), (24, 29), (28, 32), (25, 34), (19, 34)], p.edge);
            }
            PieceKind::King => {
                self.paint(&[(23, 5), (25, 5), (25, 17), (23, 17)], p.flash);
                self.paint(&[(17, 10), (31, 10), (31, 12), (17, 12)], p.flash);
                self.paint(&[(18, 24), (24, 19), (30, 24), (24, 31)], p.rim);
                self.paint(&[(21, 24), (24, 22), (27, 24), (24, 28)], p.core);
                self.paint(&[(15, 25), (18, 27), (17, 32), (15, 33)], p.edge);
            }
        }
    }

    fn paint(&mut self, shape: &[Point], color: Color) {
        for y in 0..EDGE as i32 {
            for x in 0..EDGE as i32 {
                if self.pixels[y as usize * EDGE + x as usize][3] != 0 && contains(shape, x, y) {
                    self.put(x, y, color);
                }
            }
        }
    }

    fn put(&mut self, x: i32, y: i32, [r, g, b]: Color) {
        self.pixels[y as usize * EDGE + x as usize] = [r, g, b, 255];
    }
}

const BASE: &[Point] = &[
    (16, 35),
    (31, 35),
    (34, 37),
    (37, 37),
    (40, 41),
    (39, 44),
    (8, 44),
    (7, 41),
    (10, 37),
    (13, 37),
];

fn silhouette(kind: PieceKind) -> &'static [Point] {
    match kind {
        PieceKind::Pawn => &[
            (20, 15),
            (28, 15),
            (33, 20),
            (33, 25),
            (29, 29),
            (27, 29),
            (28, 33),
            (31, 36),
            (16, 36),
            (19, 33),
            (20, 29),
            (18, 29),
            (14, 25),
            (14, 21),
        ],
        PieceKind::Knight => &[
            (14, 12),
            (19, 9),
            (19, 5),
            (24, 8),
            (29, 6),
            (30, 12),
            (35, 16),
            (35, 19),
            (41, 23),
            (41, 27),
            (37, 30),
            (33, 29),
            (28, 25),
            (25, 24),
            (22, 28),
            (24, 33),
            (30, 36),
            (12, 36),
            (8, 32),
            (9, 23),
        ],
        PieceKind::Bishop => &[
            (24, 6),
            (33, 14),
            (35, 19),
            (33, 24),
            (28, 27),
            (30, 29),
            (29, 31),
            (27, 31),
            (29, 34),
            (33, 36),
            (15, 36),
            (19, 34),
            (21, 31),
            (18, 31),
            (18, 29),
            (20, 27),
            (15, 24),
            (12, 20),
            (14, 15),
        ],
        PieceKind::Rook => &[
            (11, 11),
            (17, 11),
            (17, 15),
            (21, 15),
            (21, 11),
            (27, 11),
            (27, 15),
            (31, 15),
            (31, 11),
            (37, 11),
            (37, 20),
            (33, 24),
            (31, 24),
            (31, 33),
            (34, 36),
            (13, 36),
            (16, 33),
            (16, 24),
            (14, 23),
            (11, 20),
        ],
        PieceKind::Queen => &[
            (9, 12),
            (13, 10),
            (18, 17),
            (19, 11),
            (22, 5),
            (26, 5),
            (29, 11),
            (29, 17),
            (35, 10),
            (39, 12),
            (35, 21),
            (31, 26),
            (29, 27),
            (30, 33),
            (34, 36),
            (14, 36),
            (18, 33),
            (18, 27),
            (16, 26),
            (12, 21),
        ],
        PieceKind::King => &[
            (21, 4),
            (27, 4),
            (27, 9),
            (33, 9),
            (33, 14),
            (27, 14),
            (27, 18),
            (31, 20),
            (35, 24),
            (33, 28),
            (30, 28),
            (31, 32),
            (35, 36),
            (13, 36),
            (17, 32),
            (18, 28),
            (14, 28),
            (12, 24),
            (17, 20),
            (21, 18),
            (21, 14),
            (15, 14),
            (15, 9),
            (21, 9),
        ],
    }
}

/// The integer coordinates are doubled so the sample lands at a pixel's center.
fn contains(points: &[Point], x: i32, y: i32) -> bool {
    let (px, py) = (2 * x + 1, 2 * y + 1);
    let mut inside = false;
    for (&(ax, ay), &(bx, by)) in points.iter().zip(points.iter().cycle().skip(1)) {
        let (ax, ay, bx, by) = (2 * ax, 2 * ay, 2 * bx, 2 * by);
        if (ay > py) != (by > py) {
            let run = (bx - ax) * (py - ay);
            let position = (px - ax) * (by - ay);
            if (by > ay && position < run) || (by < ay && position > run) {
                inside = !inside;
            }
        }
    }
    inside
}

pub(super) fn piece_rgba(kind: PieceKind, side: Side, size: u32) -> Vec<u8> {
    let sprite = Sprite::draw(kind, &Light::for_side(side));
    let size = size as usize;
    let mut result = Vec::with_capacity(size * size * 4);
    for y in 0..size {
        for x in 0..size {
            let pixel = sprite.pixels[(y * EDGE / size) * EDGE + x * EDGE / size];
            result.extend_from_slice(&pixel);
        }
    }
    result
}
