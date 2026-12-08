//! Club's porcelain and graphite Staunton pieces, drawn on a 48-pixel grid.

use crate::chess::{Color as Side, Piece as PieceKind};

use super::BoardPalette;

pub(super) const BOARD: BoardPalette = BoardPalette {
    light: 0xecead1,
    dark: 0x7d9768,
    selected: [0xf1df9b, 0xb4b867],
    check: [0xf1b9a3, 0xbe7967],
    accent: 0x374b33,
    frame: 0x778268,
};

pub(super) const PIECE_COLORS: [u32; 2] = [0xf8f8f4, 0x454650];

const GRID: usize = 48;
type Point = (i32, i32);
type Rgba = [u8; 4];

struct Finish {
    outline: Rgba,
    carving: Rgba,
    shadow: Rgba,
    face: Rgba,
}

const PORCELAIN: Finish = Finish {
    outline: [52, 52, 55, 255],
    carving: [92, 94, 99, 255],
    shadow: [200, 203, 208, 255],
    face: [248, 248, 244, 255],
};

const GRAPHITE: Finish = Finish {
    outline: [26, 26, 30, 255],
    carving: [38, 38, 44, 255],
    shadow: [55, 56, 64, 255],
    face: [82, 83, 91, 255],
};

const PAWN: &[Point] = &[
    (21, 12),
    (27, 12),
    (30, 14),
    (32, 18),
    (32, 22),
    (30, 25),
    (28, 26),
    (31, 28),
    (31, 30),
    (28, 31),
    (29, 34),
    (31, 36),
    (35, 39),
    (37, 42),
    (37, 45),
    (11, 45),
    (11, 42),
    (13, 39),
    (17, 36),
    (19, 34),
    (20, 31),
    (17, 30),
    (17, 28),
    (20, 26),
    (18, 25),
    (16, 22),
    (16, 18),
    (18, 14),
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

// The mitre's diagonal slot is cut out of the silhouette, so it stays visible
// when light and dark pieces are composited on different board colors.
const BISHOP: &[Point] = &[
    (22, 5),
    (26, 5),
    (28, 7),
    (28, 9),
    (26, 11),
    (29, 13),
    (25, 24),
    (28, 25),
    (32, 15),
    (35, 20),
    (37, 25),
    (38, 30),
    (36, 34),
    (33, 37),
    (31, 39),
    (17, 39),
    (15, 37),
    (13, 34),
    (11, 30),
    (11, 26),
    (13, 21),
    (16, 16),
    (21, 11),
    (20, 9),
    (20, 7),
];

const ROOK: &[Point] = &[
    (11, 12),
    (14, 10),
    (18, 10),
    (19, 16),
    (21, 16),
    (21, 10),
    (27, 10),
    (27, 16),
    (29, 16),
    (30, 10),
    (34, 10),
    (37, 12),
    (36, 21),
    (33, 24),
    (32, 24),
    (34, 38),
    (14, 38),
    (16, 24),
    (15, 24),
    (12, 21),
];

const QUEEN: &[Point] = &[
    (7, 15),
    (7, 11),
    (9, 9),
    (13, 9),
    (16, 12),
    (16, 16),
    (19, 21),
    (21, 13),
    (19, 10),
    (19, 6),
    (22, 3),
    (26, 3),
    (29, 6),
    (29, 10),
    (27, 13),
    (29, 21),
    (32, 16),
    (32, 12),
    (35, 9),
    (39, 9),
    (41, 11),
    (41, 15),
    (38, 18),
    (34, 31),
    (31, 37),
    (31, 39),
    (17, 39),
    (17, 37),
    (14, 31),
    (10, 18),
];

const KING: &[Point] = &[
    (22, 4),
    (26, 4),
    (26, 8),
    (31, 8),
    (31, 12),
    (26, 12),
    (26, 16),
    (29, 14),
    (34, 14),
    (39, 18),
    (40, 23),
    (38, 28),
    (31, 35),
    (31, 39),
    (17, 39),
    (17, 35),
    (10, 28),
    (8, 23),
    (9, 18),
    (14, 14),
    (19, 14),
    (22, 16),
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
        PieceKind::Pawn => (PAWN, 0),
        PieceKind::Knight => (KNIGHT, 15),
        PieceKind::Bishop => (BISHOP, 14),
        PieceKind::Rook => (ROOK, 15),
        PieceKind::Queen => (QUEEN, 15),
        PieceKind::King => (KING, 15),
    };
    let foot = [
        (28 - half_width, 36),
        (20 + half_width, 36),
        (23 + half_width, 38),
        (24 + half_width, 41),
        (24 + half_width, 45),
        (24 - half_width, 45),
        (24 - half_width, 41),
        (25 - half_width, 38),
    ];
    std::array::from_fn(|index| {
        let x = index % GRID;
        let y = index / GRID;
        polygon_contains(body, x, y) || (half_width > 0 && polygon_contains(&foot, x, y))
    })
}

fn carve(kind: PieceKind, x: usize, y: usize) -> bool {
    match kind {
        PieceKind::Knight => {
            ((27..=28).contains(&x) && (15..=16).contains(&y))
                || ((35..=38).contains(&x) && y == 27)
        }
        PieceKind::Rook => y == 23,
        _ => false,
    }
}

fn texture(
    kind: PieceKind,
    silhouette: &[bool; GRID * GRID],
    finish: &Finish,
) -> [Rgba; GRID * GRID] {
    let mut pixels = [[0; 4]; GRID * GRID];
    for y in 1..GRID - 1 {
        let row = y * GRID;
        for x in 1..GRID - 1 {
            let at = row + x;
            if !silhouette[at] {
                continue;
            }
            let edge = !silhouette[at - GRID]
                || !silhouette[at + GRID]
                || !silhouette[at - 1]
                || !silhouette[at + 1];
            let plinth = kind != PieceKind::Pawn && y >= 37;
            // One broad shadow follows the turning on the right of each piece.
            let shade_start = if plinth { 33 } else { 27 + y.abs_diff(24) / 3 };
            pixels[at] = if edge {
                finish.outline
            } else if (plinth && y == 37) || carve(kind, x, y) {
                finish.carving
            } else if x >= shade_start {
                finish.shadow
            } else {
                finish.face
            };
        }
    }
    pixels
}

pub(super) fn piece_rgba(kind: PieceKind, side: Side, size: u32) -> Vec<u8> {
    let finish = match side {
        Side::White => &PORCELAIN,
        Side::Black => &GRAPHITE,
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
