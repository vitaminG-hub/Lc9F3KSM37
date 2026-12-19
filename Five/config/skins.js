/**
 * Skin-Registry für Spieler & Frau Stöcker.
 * Um eigene Skins hinzuzufügen:
 * 1) PNG-Bild in den Ordner images/ (oder images/skins/) legen.
 * 2) Hier einen Eintrag ergänzen oder den Pfad anpassen.
 * Fehlt eine Bilddatei, wird automatisch ein stilisierter Platzhalter gezeichnet — kein Absturz!
 */
export const SKINS = {
    player: [
        {
            id: "vitamin_classic",
            name: "Vitamin (Original)",
            src: "images/vitamin.png",
            accentColor: "#38bdf8",
            fallbackEmoji: "😎",
            cropTopRatio: 0.22, // Schneidet leeren oberen Rand für sauberere Skalierung ab
            isDefault: true,
        },
        {
            id: "player_kapitaen",
            name: "Kapitän (Platzhalter)",
            src: "images/skins/player_kapitaen.png",
            accentColor: "#f59e0b",
            fallbackEmoji: "🧑‍✈️",
            badgeText: "KAPT.",
            cropTopRatio: 0.0,
            isPlaceholder: true,
        },
        {
            id: "player_taucher",
            name: "Nacht-Taucher (Platzhalter)",
            src: "images/skins/player_taucher.png",
            accentColor: "#10b981",
            fallbackEmoji: "🤿",
            badgeText: "NVG",
            cropTopRatio: 0.0,
            isPlaceholder: true,
        },
    ],

    teacher: [
        {
            id: "stoecker_classic",
            name: "Frau Stöcker (Original)",
            src: "images/stoecker.png",
            accentColor: "#ef4444",
            fallbackEmoji: "👩‍🏫",
            cropTopRatio: 0.14,
            isDefault: true,
        },
        {
            id: "stoecker_direktorin",
            name: "Strenge Prüferin (Platzhalter)",
            src: "images/skins/stoecker_direktorin.png",
            accentColor: "#a855f7",
            fallbackEmoji: "📋",
            badgeText: "TEST!",
            cropTopRatio: 0.0,
            isPlaceholder: true,
        },
        {
            id: "stoecker_kapitaenin",
            name: "Yacht-Chefin (Platzhalter)",
            src: "images/skins/stoecker_kapitaenin.png",
            accentColor: "#ec4899",
            fallbackEmoji: "⚓",
            badgeText: "CHEFE",
            cropTopRatio: 0.0,
            isPlaceholder: true,
        },
    ],
};

export function getSkinById(role, id) {
    const list = SKINS[role] || [];
    return list.find(s => s.id === id) || list[0];
}
