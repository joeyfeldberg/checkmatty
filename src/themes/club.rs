//! Club's ivory and charcoal Staunton pieces, drawn on a 48-pixel grid.

use crate::render::{PieceKind, Side};

use super::BoardPalette;

pub(super) const BOARD: BoardPalette = BoardPalette {
    light: 0xe9e5ce,
    dark: 0x79916b,
    selected: [0xf1df9b, 0xb4b867],
    check: [0xf1b9a3, 0xbe7967],
    accent: 0x374b33,
    frame: 0x778268,
};

pub(super) const PIECE_COLORS: [u32; 2] = [0xf6eedc, 0x34343a];

const GRID: usize = 48;
type Point = (i32, i32);
type Rgba = [u8; 4];

struct Finish {
    outline: Rgba,
    carving: Rgba,
    shadow: Rgba,
    face: Rgba,
    bevel: Rgba,
    light: Rgba,
}

const IVORY: Finish = Finish {
    outline: [74, 61, 51, 255],
    carving: [124, 108, 92, 255],
    shadow: [187, 169, 146, 255],
    face: [227, 213, 190, 255],
    bevel: [246, 238, 220, 255],
    light: [255, 250, 237, 255],
};

const CHARCOAL: Finish = Finish {
    outline: [23, 22, 25, 255],
    carving: [35, 33, 38, 255],
    shadow: [52, 52, 58, 255],
    face: [75, 76, 81, 255],
    bevel: [101, 103, 107, 255],
    light: [132, 135, 135, 255],
};

const PAWN: &[Point] = &[
    (21, 14),
    (27, 14),
    (31, 17),
    (32, 21),
    (31, 24),
    (27, 27),
    (30, 29),
    (30, 31),
    (27, 32),
    (29, 36),
    (32, 39),
    (16, 39),
    (19, 36),
    (21, 32),
    (18, 31),
    (18, 29),
    (21, 27),
    (17, 24),
    (16, 21),
    (17, 17),
];

const KNIGHT: &[Point] = &[
    (14, 35),
    (12, 31),
    (10, 25),
    (10, 20),
    (12, 15),
    (16, 11),
    (17, 6),
    (20, 6),
    (23, 10),
    (25, 8),
    (27, 8),
    (28, 12),
    (31, 15),
    (35, 20),
    (39, 22),
    (40, 24),
    (40, 28),
    (37, 30),
    (33, 29),
    (30, 26),
    (27, 24),
    (26, 24),
    (25, 28),
    (27, 33),
    (30, 36),
    (32, 39),
    (13, 39),
];

const BISHOP: &[Point] = &[
    (22, 6),
    (26, 6),
    (28, 8),
    (27, 10),
    (33, 17),
    (35, 22),
    (33, 26),
    (28, 29),
    (30, 31),
    (29, 33),
    (27, 34),
    (31, 39),
    (17, 39),
    (21, 34),
    (19, 33),
    (18, 31),
    (20, 29),
    (15, 26),
    (13, 22),
    (15, 17),
    (21, 10),
    (20, 8),
];

const ROOK: &[Point] = &[
    (12, 11),
    (19, 11),
    (19, 16),
    (21, 16),
    (21, 11),
    (27, 11),
    (27, 16),
    (29, 16),
    (29, 11),
    (36, 11),
    (36, 21),
    (32, 25),
    (30, 25),
    (31, 32),
    (33, 36),
    (36, 39),
    (12, 39),
    (15, 36),
    (17, 32),
    (18, 25),
    (16, 25),
    (12, 21),
];

const QUEEN: &[Point] = &[
    (9, 14),
    (9, 11),
    (13, 10),
    (16, 12),
    (16, 15),
    (18, 19),
    (19, 13),
    (18, 10),
    (20, 8),
    (22, 9),
    (23, 12),
    (24, 17),
    (25, 12),
    (26, 9),
    (28, 8),
    (30, 10),
    (29, 13),
    (30, 19),
    (32, 15),
    (32, 12),
    (35, 10),
    (39, 11),
    (39, 14),
    (37, 16),
    (34, 25),
    (31, 29),
    (29, 29),
    (28, 34),
    (34, 39),
    (14, 39),
    (20, 34),
    (19, 29),
    (17, 29),
    (14, 25),
    (11, 16),
];

const KING: &[Point] = &[
    (22, 4),
    (26, 4),
    (26, 8),
    (31, 8),
    (31, 12),
    (26, 12),
    (26, 15),
    (31, 15),
    (35, 18),
    (36, 22),
    (34, 26),
    (30, 30),
    (29, 30),
    (29, 34),
    (34, 39),
    (14, 39),
    (19, 34),
    (19, 30),
    (18, 30),
    (14, 26),
    (12, 22),
    (13, 18),
    (17, 15),
    (22, 15),
    (22, 12),
    (17, 12),
    (17, 8),
    (22, 8),
];

fn polygon_contains(points: &[Point], x: usize, y: usize) -> bool {
    let px = x as i32 * 2 + 1;
    let py = y as i32 * 2 + 1;
    let mut inside = false;
    for (&(ax, ay), &(bx, by)) in points.iter().zip(points.iter().cycle().skip(1)) {
        let (ax, ay, bx, by) = (ax * 2, ay * 2, bx * 2, by * 2);
        if (ay > py) != (by > py) {
            let cross = (px - ax) * (by - ay) - (py - ay) * (bx - ax);
            if (by > ay && cross < 0) || (by < ay && cross > 0) {
                inside = !inside;
            }
        }
    }
    inside
}

fn silhouette(kind: PieceKind) -> [bool; GRID * GRID] {
    let (body, half_width) = match kind {
        PieceKind::Pawn => (PAWN, 13),
        PieceKind::Knight => (KNIGHT, 16),
        PieceKind::Bishop => (BISHOP, 15),
        PieceKind::Rook => (ROOK, 16),
        PieceKind::Queen => (QUEEN, 16),
        PieceKind::King => (KING, 16),
    };
    let foot = [
        (29 - half_width, 35),
        (19 + half_width, 35),
        (22 + half_width, 39),
        (24 + half_width, 41),
        (24 + half_width, 43),
        (22 + half_width, 45),
        (26 - half_width, 45),
        (24 - half_width, 43),
        (24 - half_width, 41),
        (26 - half_width, 39),
    ];
    std::array::from_fn(|index| {
        let x = index % GRID;
        let y = index / GRID;
        polygon_contains(body, x, y) || polygon_contains(&foot, x, y)
    })
}

fn carve(kind: PieceKind, x: usize, y: usize) -> bool {
    match kind {
        PieceKind::Pawn => y == 30,
        PieceKind::Knight => {
            ((27..=28).contains(&x) && (15..=16).contains(&y))
                || ((36..=38).contains(&x) && y == 24)
                || ((35..=38).contains(&x) && y == 27)
                || ((13..=21).contains(&y) && (26..=28).contains(&(x + y / 2)))
                || ((22..=34).contains(&y) && x == 14 + (y - 22) / 4)
        }
        PieceKind::Bishop => ((15..=24).contains(&y) && (35..=37).contains(&(x + y))) || y == 31,
        PieceKind::Rook => y == 21 || y == 24,
        PieceKind::Queen => y == 25 || y == 29,
        PieceKind::King => y == 28 || y == 31,
    }
}

fn texture(
    kind: PieceKind,
    silhouette: &[bool; GRID * GRID],
    finish: &Finish,
) -> [Rgba; GRID * GRID] {
    let mut pixels = [[0; 4]; GRID * GRID];
    for y in 2..GRID - 2 {
        let row = y * GRID;
        for x in 1..GRID - 1 {
            let at = row + x;
            if !silhouette[at] {
                continue;
            }
            let top = !silhouette[at - GRID];
            let bottom = !silhouette[at + GRID];
            let left = !silhouette[at - 1];
            let right = !silhouette[at + 1];
            pixels[at] = if top || bottom || left || right {
                finish.outline
            } else if y == 41 || carve(kind, x, y) {
                finish.carving
            } else if y == 39 {
                finish.bevel
            } else if y >= 42 || x >= 30 || !silhouette[at + GRID * 2] {
                finish.shadow
            } else if !silhouette[at - GRID * 2] && x <= 26 {
                finish.light
            } else if x < 25 {
                finish.bevel
            } else {
                finish.face
            };
        }
    }
    pixels
}

pub(super) fn piece_rgba(kind: PieceKind, side: Side, size: u32) -> Vec<u8> {
    let finish = match side {
        Side::White => &IVORY,
        Side::Black => &CHARCOAL,
    };
    let pixels = texture(kind, &silhouette(kind), finish);
    let size = size as usize;
    let mut rgba = Vec::with_capacity(size * size * 4);
    for y in 0..size {
        let row = y * GRID / size * GRID;
        for x in 0..size {
            rgba.extend_from_slice(&pixels[row + x * GRID / size]);
        }
    }
    rgba
}
