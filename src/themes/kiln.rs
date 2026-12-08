//! A fired-clay board with hand-cut glazed ceramic pieces.

use crate::chess::{Color as Side, Piece as PieceKind};

pub(super) const BOARD: super::BoardPalette = super::BoardPalette {
    light: 0xe9d7af,
    dark: 0xae6f55,
    selected: [0xf3d584, 0xd9a054],
    check: [0xeeb1a1, 0xc35d50],
    accent: 0x284940,
    frame: 0x556257,
};

const GRID: usize = 48;
type Point = (i32, i32);
type Color = [u8; 4];

struct Glaze {
    outline: Color,
    shade: Color,
    body: Color,
    wash: Color,
    shine: Color,
    cut: Color,
    clay: Color,
}

const BONE: Glaze = Glaze {
    outline: [70, 46, 39, 255],
    shade: [179, 129, 92, 255],
    body: [230, 199, 157, 255],
    wash: [251, 227, 186, 255],
    shine: [255, 247, 217, 255],
    cut: [151, 74, 51, 255],
    clay: [181, 94, 58, 255],
};

const BOTTLE: Glaze = Glaze {
    outline: [20, 35, 32, 255],
    shade: [30, 60, 55, 255],
    body: [42, 88, 74, 255],
    wash: [64, 123, 99, 255],
    shine: [122, 169, 132, 255],
    cut: [172, 201, 153, 255],
    clay: [148, 82, 56, 255],
};

const FOOT: &[Point] = &[
    (15, 34),
    (33, 34),
    (35, 37),
    (39, 40),
    (39, 43),
    (36, 45),
    (12, 45),
    (9, 43),
    (9, 40),
    (13, 37),
];

const PAWN: &[Point] = &[
    (20, 11),
    (28, 11),
    (32, 14),
    (33, 18),
    (31, 22),
    (28, 24),
    (28, 28),
    (33, 35),
    (15, 35),
    (20, 28),
    (20, 24),
    (17, 22),
    (15, 18),
    (16, 14),
];

const KNIGHT: &[Point] = &[
    (16, 6),
    (20, 10),
    (23, 9),
    (27, 7),
    (28, 13),
    (34, 16),
    (41, 24),
    (41, 27),
    (36, 31),
    (30, 29),
    (26, 25),
    (24, 28),
    (25, 31),
    (33, 35),
    (13, 37),
    (13, 30),
    (10, 27),
    (10, 19),
    (13, 13),
];

const BISHOP: &[Point] = &[
    (24, 4),
    (32, 12),
    (35, 19),
    (34, 23),
    (30, 27),
    (27, 27),
    (28, 31),
    (34, 36),
    (14, 36),
    (20, 31),
    (21, 27),
    (18, 27),
    (14, 23),
    (13, 19),
    (16, 12),
];

const ROOK: &[Point] = &[
    (10, 8),
    (17, 8),
    (17, 14),
    (20, 14),
    (20, 8),
    (28, 8),
    (28, 14),
    (31, 14),
    (31, 8),
    (38, 8),
    (38, 20),
    (34, 24),
    (30, 24),
    (31, 31),
    (35, 36),
    (13, 36),
    (17, 31),
    (18, 24),
    (14, 24),
    (10, 20),
];

const QUEEN: &[Point] = &[
    (7, 12),
    (10, 10),
    (14, 11),
    (17, 18),
    (19, 9),
    (24, 4),
    (29, 9),
    (31, 18),
    (34, 11),
    (38, 10),
    (41, 12),
    (37, 25),
    (30, 27),
    (29, 30),
    (35, 36),
    (13, 36),
    (19, 30),
    (18, 27),
    (11, 25),
];

const KING: &[Point] = &[
    (21, 3),
    (27, 3),
    (27, 8),
    (34, 8),
    (34, 14),
    (27, 14),
    (27, 17),
    (32, 19),
    (35, 23),
    (33, 27),
    (29, 29),
    (31, 33),
    (36, 37),
    (12, 37),
    (17, 33),
    (19, 29),
    (15, 27),
    (13, 23),
    (16, 19),
    (21, 17),
    (21, 14),
    (14, 14),
    (14, 8),
    (21, 8),
];

fn inside(polygon: &[Point], x: usize, y: usize) -> bool {
    let x = x as i32 * 2 + 1;
    let y = y as i32 * 2 + 1;
    let mut filled = false;
    for (&(ax, ay), &(bx, by)) in polygon.iter().zip(polygon.iter().cycle().skip(1)) {
        let (ax, ay, bx, by) = (ax * 2, ay * 2, bx * 2, by * 2);
        if (ay > y) != (by > y) {
            let dx = (x - ax) * (by - ay);
            let dy = (y - ay) * (bx - ax);
            if (by > ay && dx < dy) || (by < ay && dx > dy) {
                filled = !filled;
            }
        }
    }
    filled
}

fn outline(mask: &[bool; GRID * GRID], x: usize, y: usize) -> bool {
    let at = y * GRID + x;
    !mask[at - 1] || !mask[at + 1] || !mask[at - GRID] || !mask[at + GRID]
}

/// Incised glaze marks, for definition at low terminal resolutions as well.
fn engraving(kind: PieceKind, x: i32, y: i32) -> bool {
    let center = (x - 24).abs();
    match kind {
        PieceKind::Pawn => (15..=21).contains(&y) && center + (y - 18).abs() <= 3,
        PieceKind::Knight => {
            ((27..=29).contains(&x) && (16..=18).contains(&y))
                || ((35..=37).contains(&x) && (25..=26).contains(&y))
                || ((20..=29).contains(&y) && x == 14 + (29 - y) / 3)
        }
        PieceKind::Bishop => (13..=21).contains(&y) && (x - (34 - (y - 12))).abs() <= 1,
        PieceKind::Rook => {
            ((22..=25).contains(&x) && (24..=31).contains(&y))
                || ((17..=30).contains(&x) && y == 19)
        }
        PieceKind::Queen => {
            (19..=24).contains(&y) && ((center == 0 && y == 19) || center + (y - 22).abs() == 2)
                || ((18..=30).contains(&x) && y == 26)
        }
        PieceKind::King => (21..=28).contains(&y) && (center == 0 || (y == 23 && center <= 3)),
    }
}

fn ceramic_color(
    kind: PieceKind,
    glaze: &Glaze,
    mask: &[bool; GRID * GRID],
    x: usize,
    y: usize,
) -> Color {
    if outline(mask, x, y) {
        return glaze.outline;
    }
    if y >= 42 {
        return glaze.clay;
    }
    if y == 40 {
        return glaze.wash;
    }
    if y == 38 {
        return glaze.shade;
    }
    if engraving(kind, x as i32, y as i32) {
        return glaze.cut;
    }

    let rim = (2..=4).find(|&distance| !mask[y * GRID + x.saturating_sub(distance)]);
    let lit = x * 2 + y / 3;
    if matches!(rim, Some(2)) && y < 36 {
        glaze.shine
    } else if lit < 45 {
        glaze.wash
    } else if lit > 65 {
        glaze.shade
    } else {
        glaze.body
    }
}

pub(super) fn piece_rgba(kind: PieceKind, side: Side, size: u32) -> Vec<u8> {
    let silhouette = match kind {
        PieceKind::Pawn => PAWN,
        PieceKind::Knight => KNIGHT,
        PieceKind::Bishop => BISHOP,
        PieceKind::Rook => ROOK,
        PieceKind::Queen => QUEEN,
        PieceKind::King => KING,
    };
    let glaze = match side {
        Side::White => &BONE,
        Side::Black => &BOTTLE,
    };
    let mut mask = [false; GRID * GRID];
    for y in 1..GRID - 1 {
        for x in 1..GRID - 1 {
            mask[y * GRID + x] = inside(silhouette, x, y) || inside(FOOT, x, y);
        }
    }
    let mut sprite = [[0; 4]; GRID * GRID];
    for y in 1..GRID - 1 {
        for x in 1..GRID - 1 {
            let at = y * GRID + x;
            if mask[at] {
                sprite[at] = ceramic_color(kind, glaze, &mask, x, y);
            }
        }
    }

    let size = size as usize;
    let mut output = Vec::with_capacity(size * size * 4);
    for y in 0..size {
        let row = y * GRID / size * GRID;
        for x in 0..size {
            output.extend_from_slice(&sprite[row + x * GRID / size]);
        }
    }
    output
}
