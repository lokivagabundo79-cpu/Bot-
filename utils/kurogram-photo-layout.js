"use strict";

// Centraliza as imagens verticais sobre um fundo neutro, preservando seu
// conteúdo, para que o Discord não mostre o retrato grudado à margem esquerda.
// O Discord não oferece alinhamento horizontal para MediaGallery (Components V2).
// Instale "sharp" no projeto (npm install sharp) para ativar esta função.
let sharp = null;
let warned = false;
try { sharp = require("sharp"); } catch (_) {
  // Sem a dependência, o bot continua funcionando e mantém a foto original.
}

async function prepareCenteredImage(buffer, extension = ".jpg") {
  const original = { buffer, extension };
  if (!sharp) {
    if (!warned) {
      warned = true;
      console.warn("[Kurogram] Centralização opcional desativada: execute 'npm install sharp'.");
    }
    return original;
  }
  // GIFs animados permanecem sem edição para não perder a animação.
  if (String(extension).toLowerCase() === ".gif") return original;
  try {
    const meta = await sharp(buffer, { limitInputPixels: 50_000_000 }).metadata();
    if (!meta.width || !meta.height || meta.pages > 1) return original;
    const rotated = [5, 6, 7, 8].includes(meta.orientation);
    const w = rotated ? meta.height : meta.width;
    const h = rotated ? meta.width : meta.height;
    // Não altera fotos quadradas ou paisagem, que já ocupam a largura do card.
    if (w / h >= 0.95) return original;
    const size = Math.min(1440, Math.max(w, h));
    const result = await sharp(buffer, { limitInputPixels: 50_000_000 })
      .rotate()
      .resize(size, size, {
        fit: "contain",
        background: { r: 13, g: 15, b: 19, alpha: 1 }
      })
      .jpeg({ quality: 90, mozjpeg: true })
      .toBuffer();
    return { buffer: result, extension: ".jpg" };
  } catch (err) {
    console.warn("[Kurogram] Imagem mantida no formato original:", err?.message);
    return original;
  }
}

module.exports = { prepareCenteredImage };
