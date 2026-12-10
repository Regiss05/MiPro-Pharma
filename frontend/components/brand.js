// Identité visuelle MiPro (Millennium Project). Images importées comme modules : Next les place dans .next/static (aucun dossier public nécessaire).
import logo from "./brand/mipro-logo.png";            // logo complet, pour fonds clairs
import logoDark from "./brand/mipro-logo-dark.png";   // logo complet, pour fonds sombres
import logoWhite from "./brand/mipro-logo-white.png"; // logo complet tout blanc, pour fonds colorés (thème de la pharmacie)
import mark from "./brand/mipro-mark.png";            // marque seule (cercle + M), fonds clairs
import markWhite from "./brand/mipro-mark-white.png"; // marque seule, tout blanc
const u=x=>x.src||x;
export const BRAND={name:"MiPro",tagline:"Millennium Project",logo:u(logo),logoDark:u(logoDark),logoWhite:u(logoWhite),mark:u(mark),markWhite:u(markWhite)};
