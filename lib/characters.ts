/**
 * Every named character in Kane's books, with their face and full profile card.
 *
 * Built from KD's art in design/characters/originals/ (two images per
 * character: a face-only portrait and a full-body profile with their bio).
 * The web copies live in public/characters/faces/ and public/characters/profiles/,
 * named by slug. `faceSource` and `profileSource` are the original file names,
 * so any match can be traced back to KD's file.
 *
 * world "kane"    = the World of Kane: Kane, his four consorts and his 12 children.
 * world "streets" = the Florida crime saga: the 3KG Syndicate and its circle,
 *                   the Vietnamese Cartel, the Cozier Clan and the Riders.
 *
 * Human-readable version of this list: design/characters/README.md
 */

export type CharacterWorld = "kane" | "streets"

export type CharacterGroup =
    | "3KG Syndicate"
    | "Independent"
    | "Vietnamese Cartel"
    | "Cozier Clan"
    | "The Riders"
    | "Kane"
    | "Kane's consorts"
    | "Kane's children"

export interface BookCharacter {
    slug: string
    name: string
    world: CharacterWorld
    group: CharacterGroup
    /** One line from their profile card. */
    note: string
    /** Face-only portrait, 512px WebP. */
    face: string
    /** Full-body profile card with bio, up to 1400px WebP. */
    profile: string
    faceSource: string
    profileSource: string
}

const entry = (
    slug: string,
    name: string,
    world: CharacterWorld,
    group: CharacterGroup,
    note: string,
    faceSource: string,
    profileSource: string,
): BookCharacter => ({
    slug,
    name,
    world,
    group,
    note,
    face: `/characters/faces/${slug}.webp`,
    profile: `/characters/profiles/${slug}.webp`,
    faceSource,
    profileSource,
})

export const BOOK_CHARACTERS: BookCharacter[] = [
    // 3KG Syndicate
    entry("joshua-jennings", "Joshua Jennings", "streets", "3KG Syndicate", "Boss of the 3KGs, founder", "IMG_0756", "4CC1CAB0-92EE-47C3-BEEF-13AD2AEC3417"),
    entry("sasha-jennings", "Sasha Jennings", "streets", "3KG Syndicate", "Joshua's wife; mother of Chance and Chase", "IMG_0778", "AD055B22-2D55-4768-85EA-243536BA6D1B"),
    entry("chase-jennings", "Chase Jennings", "streets", "3KG Syndicate", "Joshua's son; Chance's twin, murdered by Meshack", "IMG_0759", "3EA91BDA-C863-42A6-A769-48FDA43557FC"),
    entry("chance-jennings", "Chance Jennings", "streets", "3KG Syndicate", "Surviving twin; heir to the 3KG empire", "IMG_0760", "6B2B2576-C1C8-4212-A39C-F413A367B5C9"),
    entry("soldier-jennings", "Kalvin \"Soldier\" Jennings", "streets", "3KG Syndicate", "Joshua's youngest son; leads a movement", "IMG_0781", "C3132861-C719-4007-BD47-775CC54E1AC5"),
    entry("tony-jennings-sr", "Tony Jennings Sr.", "streets", "3KG Syndicate", "Original 3KG enforcer", "IMG_0754", "F1F92611-7453-4662-BF36-6FAB90DE9205"),
    entry("meghan-jennings", "Meghan Jennings", "streets", "3KG Syndicate", "Tony Sr.'s wife; mother of Tony Jr.", "IMG_0773", "783C7C7E-31E5-4620-A8B2-E4C64B955BAD"),
    entry("tony-jennings-jr", "Tony Jennings Jr.", "streets", "3KG Syndicate", "Chemist; son of Tony Sr.", "IMG_0780", "863FF165-6AFA-47BD-BAE8-F55EE1D360D7"),
    entry("stacey-jennings", "Stacey Jennings", "streets", "3KG Syndicate", "The family's healer and teacher", "IMG_0771", "8F261F2E-A85C-4B3C-98D9-18A8A1B7A08F"),
    entry("lisa-sanders", "Lisa Sanders", "streets", "3KG Syndicate", "Mother of Stacey and Soldier; Joshua's confidante", "IMG_0775", "36CF666F-218C-4EF9-BF2A-8424B667B1C5"),
    entry("brian-streeter", "Brian Streeter", "streets", "3KG Syndicate", "Original 3KG leader", "IMG_0753", "89F567C7-C0CB-459A-AD4C-3B4DA93CC2C6"),
    entry("kareem-lewis", "Kareem Lewis", "streets", "3KG Syndicate", "Early 3KG negotiator", "IMG_0755", "168B6510-55FE-4893-83CA-8617D815A7BF"),
    entry("sabrina-page", "Sabrina Page", "streets", "3KG Syndicate", "Kareem's partner; mother of Paula", "IMG_0777", "BEA54684-088D-49FE-B692-B2DA9A879BD5"),
    entry("paula-lewis", "Paula Lewis", "streets", "3KG Syndicate", "Daughter of Kareem and Sabrina", "IMG_0774", "EA57D870-B7BF-4D4A-AB4E-11F286270AA3"),
    entry("fred-bivens", "Fred \"Bang\" Bivens", "streets", "3KG Syndicate", "Joshua's lieutenant", "IMG_0758", "5F7B84ED-8CAB-4C6D-9E12-4C2031370E9C"),
    entry("wanda-bivens", "Wanda Bivens", "streets", "3KG Syndicate", "Fred's wife", "IMG_0770", "157DF74B-AE90-46D9-82E0-30AF29EE40DD"),
    entry("saab-jeannot", "Saab Jeannot", "streets", "3KG Syndicate", "Haitian underworld leader; 3KG right-hand man", "IMG_0757", "56F9307A-9FBD-4510-957B-982CB6181927"),
    entry("rip-anderson", "Rip Anderson", "streets", "3KG Syndicate", "Underboss under Chance", "IMG_0761", "0479FC61-F4FD-4D99-B773-5777C0B8E64D"),
    entry("joe-gibbs", "Joe Gibbs", "streets", "3KG Syndicate", "Underboss alongside Chase", "IMG_0762", "AB9B75A9-F98E-492B-90A7-608E63898E58"),
    entry("meshack-owens", "Meshack Owens", "streets", "3KG Syndicate", "Betrayed and murdered Chase", "IMG_0763", "DC3D9FA0-6481-4426-B7C9-5112AEADD611"),
    entry("paul-orlando", "Paul Orlando", "streets", "3KG Syndicate", "Disciple in Soldier's movement", "IMG_0772", "634D3187-7778-43DF-A676-82F27076E851"),
    entry("pastor-pop", "Pastor Pop", "streets", "3KG Syndicate", "Bunnell's pastor", "IMG_0782", "4E230652-211E-4AD4-8750-7755A6D1CDC6"),
    entry("aunt-susie", "Aunt Susie", "streets", "3KG Syndicate", "Raised Brian Streeter", "IMG_0783", "A21989B9-D75A-4AF0-B788-8268F29C90D6"),
    entry("uncle-spaz", "Uncle Spaz", "streets", "3KG Syndicate", "Raised Brian Streeter with Aunt Susie", "IMG_0784", "324B36F5-A911-4978-B374-9964FB93CD5B"),
    // Independent
    entry("mr-stefka", "Mr. Stefka", "streets", "Independent", "International supplier from Eastern Europe", "IMG_0765", "665A8E95-922E-44BF-81F3-1CF0ECFB512D"),
    entry("ackerman", "Ackerman", "streets", "Independent", "Named in Mr. Stefka's bio; match is the weakest (hat in face, none in profile)", "IMG_0767", "IMG_7692"),
    // Vietnamese Cartel
    entry("xue-lee", "Xue Lee", "streets", "Vietnamese Cartel", "Patriarch of the cartel", "IMG_0769", "281E11F9-075C-42F4-A30A-0A5AE84B68D7"),
    entry("michael-lu", "Michael Lu", "streets", "Vietnamese Cartel", "Xue Lee's second-in-command", "IMG_0768", "F6CFC610-4CD8-40A7-9127-17951CB55813"),
    entry("julian-xi", "Julian Xi", "streets", "Vietnamese Cartel", "Third-in-command", "IMG_0766", "21D98479-8D4E-4D98-9AAC-A33AE8EDD501"),
    entry("wei-wei-go", "Wei Wei Go", "streets", "Vietnamese Cartel", "Xue Lee's niece; romance with Brian Streeter", "IMG_0776", "708CAA4D-F1E8-4C9B-B637-1266DA246E2F"),
    // Cozier Clan
    entry("roswell-cozier", "Roswell Cozier", "streets", "Cozier Clan", "Leader of the clan", "IMG_0787", "E280A6B9-AF07-4EF7-A783-4E79DFEBF2EE"),
    entry("buckhead-cozier", "Buckhead Cozier", "streets", "Cozier Clan", "Second-in-command", "IMG_0791", "97EEF5FA-E988-4925-B7F5-052B43F9D8A3"),
    entry("brook-cozier", "Brook Cozier", "streets", "Cozier Clan", "Strategist", "IMG_0788", "ECF2F4F1-6F19-47DE-9A2B-F6261E2EA2B5"),
    entry("bunnell-cozier", "Bunnell Cozier", "streets", "Cozier Clan", "Future leader; bridge to Soldier's movement", "IMG_0789", "FCBF8904-E631-4981-B1DE-B725B6572986"),
    entry("sandy-cozier", "Sandy Cozier", "streets", "Cozier Clan", "Technology and surveillance", "IMG_0785", "33C903A7-A20A-49C0-8840-34F9D8B4BEB0"),
    entry("belmont-cozier", "Belmont Cozier", "streets", "Cozier Clan", "Youngest operative", "IMG_0786", "0EE216D2-4AC1-4548-ACDC-6C19B1530175"),
    // The Riders
    entry("spider", "Spider", "streets", "The Riders", "Lead enforcer, the crew's elder", "IMG_0792", "4152BA5F-C9A0-4EF6-8EA6-237B0C214840"),
    entry("loc", "Loc", "streets", "The Riders", "Close-combat enforcer", "IMG_0793", "7ECA3409-922A-4DC9-9D77-B67FA869EF38"),
    entry("dodge", "Dodge", "streets", "The Riders", "Driver and escape artist", "IMG_0794", "74796B7A-5AC1-4D36-94A5-A2730506E69F"),
    entry("damien", "Damien", "streets", "The Riders", "Youngest member, sniper", "IMG_0795", "03A6B232-9443-4ED0-9124-E53E0E3B64A2"),
    // Kane
    entry("kane", "Kane", "kane", "Kane", "The Creator, the Keeper, the Guide", "D22F89E3-6955-4D5B-ADED-DD77C333B4EB", "IMG_0801"),
    // Kane's consorts
    entry("patrice", "Patrice", "kane", "Kane's consorts", "First consort; mother of Surelis, Ballion, Tutuk", "IMG_0796", "A987544C-6968-4DC3-9FC8-B0B306A81464"),
    entry("renee", "Renee", "kane", "Kane's consorts", "Desert Antelope Woman; mother of Remiz, Kada, Mevel", "IMG_0797", "C56CE882-B2DA-4D19-97B6-30FE3859577E"),
    entry("lynn", "Lynn", "kane", "Kane's consorts", "Crimson Songbird; mother of Zam, Lipzunik, Dinlo", "IMG_0798", "768FB572-8589-4E08-9AAC-0537BE221D52"),
    entry("tevy", "Tevy", "kane", "Kane's consorts", "Winter Whisper Woman; mother of Axleen, Sunnet, Yvoniz", "IMG_0800", "6DE156CE-5C63-4EF1-B706-74B048979E36"),
    // Kane's children
    entry("surelis", "Surelis", "kane", "Kane's children", "Firstborn; love", "IMG_4425", "64F23825-B1C9-4EF3-A348-633E077363BC"),
    entry("zam", "Zam", "kane", "Kane's children", "Second child; knowledge", "IMG_4428", "2603717A-5372-4E55-8378-D63F1CFD0F59"),
    entry("ballion", "Ballion", "kane", "Kane's children", "Third child; ambition", "IMG_4429", "AD28FAFE-12F2-4458-BF6C-A8D7BE400938"),
    entry("tutuk", "Tutuk", "kane", "Kane's children", "Strength and divine justice", "IMG_4396", "5C8D05ED-766C-496C-AEBB-5D6102476A25"),
    entry("lipzunik", "Lipzunik", "kane", "Kane's children", "Lord of Depression", "IMG_4426", "2F72136B-23F3-4473-8B7A-CD9B763BFEFD"),
    entry("remiz", "Remiz", "kane", "Kane's children", "Sixth child; growth", "IMG_4430", "0C035452-914D-4B41-9D25-B5DE993284C5"),
    entry("kada", "Kada", "kane", "Kane's children", "Comfort and compassion", "IMG_4431", "D95287EF-19F8-41BE-B1A9-37D9C388F304"),
    entry("axleen", "Axleen", "kane", "Kane's children", "Lust and self-discovery", "IMG_4432", "EA7AD10C-FA32-445D-854E-2D7D41158B31"),
    entry("mevel", "Mevel", "kane", "Kane's children", "Ninth child; riches", "IMG_4433", "B657F870-6380-4791-B8F6-ED49701D902D"),
    entry("sunnet", "Sunnet", "kane", "Kane's children", "Clairvoyance", "IMG_4434", "2C93C23E-27DB-41E1-B6A3-151D6F88FF72"),
    entry("dinlo", "Dinlo", "kane", "Kane's children", "Youngest child; patience", "IMG_4435", "C60F1032-F669-4CBF-AA15-4A3D1BC2D1EC"),
    entry("yvoniz", "Yvoniz", "kane", "Kane's children", "Lady of Perception", "IMG_4436", "0EDD6BEF-6763-4855-829D-E2C310A3595D"),
]

const bySlug = new Map(BOOK_CHARACTERS.map((c) => [c.slug, c]))

export function getCharacter(slug: string): BookCharacter | undefined {
    return bySlug.get(slug)
}

export function charactersInGroup(group: CharacterGroup): BookCharacter[] {
    return BOOK_CHARACTERS.filter((c) => c.group === group)
}
