mod afterimage;
mod alpine;
mod blueprint;
mod club;
mod kiln;
mod nocturne;

use clap::ValueEnum;
use serde::{Deserialize, Serialize};

use crate::{
    chess::{Color as Side, Piece as PieceKind},
    press_pieces::press_piece_rgba,
};

#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Hash, ValueEnum, Serialize, Deserialize)]
#[serde(rename_all = "kebab-case")]
pub(crate) enum ThemeId {
    #[default]
    Club,
    ArtDeco,
    Nocturne,
    Kiln,
    Afterimage,
    Alpine,
    Blueprint,
}

#[derive(Clone, Copy, Serialize)]
pub(super) struct BoardPalette {
    pub light: u32,
    pub dark: u32,
    pub selected: [u32; 2],
    pub check: [u32; 2],
    pub accent: u32,
    pub frame: u32,
}

#[derive(Clone, Copy, Default, Serialize)]
pub(crate) struct Appearance {
    pub board: ThemeId,
    pub pieces: ThemeId,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub(super) struct Theme {
    id: ThemeId,
    name: &'static str,
    board: BoardPalette,
    piece_colors: [u32; 2],
    #[serde(skip)]
    paint: fn(PieceKind, Side, u32) -> Vec<u8>,
}

pub(super) const THEMES: &[Theme] = &[
    Theme {
        id: ThemeId::Club,
        name: "Club",
        board: club::BOARD,
        piece_colors: club::PIECE_COLORS,
        paint: club::piece_rgba,
    },
    Theme {
        id: ThemeId::ArtDeco,
        name: "Art Deco",
        board: BoardPalette {
            light: 0xe4d7b9,
            dark: 0xad9778,
            selected: [0xe9c9a9, 0xcba47e],
            check: [0xe6ad9a, 0xce8a75],
            accent: 0xa63125,
            frame: 0xccc0a7,
        },
        piece_colors: [0xc79053, 0x2a4a56],
        paint: press_piece_rgba,
    },
    Theme {
        id: ThemeId::Nocturne,
        name: "Nocturne",
        board: nocturne::BOARD,
        piece_colors: [0xd6dfee, 0x493258],
        paint: nocturne::piece_rgba,
    },
    Theme {
        id: ThemeId::Kiln,
        name: "Kiln",
        board: kiln::BOARD,
        piece_colors: [0xf2dfc0, 0x194d44],
        paint: kiln::piece_rgba,
    },
    Theme {
        id: ThemeId::Afterimage,
        name: "Afterimage",
        board: afterimage::BOARD,
        piece_colors: [0x43e6fc, 0xed4487],
        paint: afterimage::piece_rgba,
    },
    Theme {
        id: ThemeId::Alpine,
        name: "Alpine",
        board: alpine::BOARD,
        piece_colors: [0xdcefef, 0x285345],
        paint: alpine::piece_rgba,
    },
    Theme {
        id: ThemeId::Blueprint,
        name: "Blueprint",
        board: blueprint::BOARD,
        piece_colors: [0xc5e8ec, 0x504b6a],
        paint: blueprint::piece_rgba,
    },
];

pub(crate) const TILE_SIZE: u32 = 192;

/// Straight-alpha RGBA tiles for the SDK frontend, white first, then black.
pub(crate) fn piece_atlas(theme_id: ThemeId) -> Vec<u8> {
    const KINDS: [PieceKind; 6] = [
        PieceKind::Pawn,
        PieceKind::Knight,
        PieceKind::Bishop,
        PieceKind::Rook,
        PieceKind::Queen,
        PieceKind::King,
    ];
    let theme = THEMES
        .iter()
        .find(|theme| theme.id == theme_id)
        .expect("every theme identifier has an entry");
    let mut atlas = Vec::with_capacity(12 * (TILE_SIZE * TILE_SIZE * 4) as usize);
    for side in [Side::White, Side::Black] {
        for kind in KINDS {
            atlas.extend((theme.paint)(kind, side, TILE_SIZE));
        }
    }
    atlas
}
