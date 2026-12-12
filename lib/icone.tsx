import { ImageResponse } from "next/og";

// Livre ouvert / fiche géométrique centré dans ~72 % de la surface pour rester intact en découpe « maskable ».
export function dessinerIcone(taille: number) {
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          background: "linear-gradient(145deg, #312e81 0%, #171c2b 58%, #0d1017 100%)",
        }}
      >
        <svg width={taille * 0.72} height={taille * 0.72} viewBox="0 0 100 100">
          <rect x="16" y="14" width="68" height="72" rx="12" fill="#1e2538" stroke="#818cf8" strokeWidth="4" />
          <path d="M50 22 L50 78" stroke="#4f46e5" strokeWidth="3" strokeLinecap="round" />
          <path d="M27 32 L43 32" stroke="#e0e7ff" strokeWidth="4.5" strokeLinecap="round" />
          <path d="M27 44 L43 44" stroke="#a5b4fc" strokeWidth="3.5" strokeLinecap="round" />
          <path d="M27 56 L40 56" stroke="#a5b4fc" strokeWidth="3.5" strokeLinecap="round" />
          <path d="M57 32 L73 32" stroke="#e0e7ff" strokeWidth="4.5" strokeLinecap="round" />
          <path d="M57 44 L73 44" stroke="#a5b4fc" strokeWidth="3.5" strokeLinecap="round" />
          <path d="M57 56 L70 56" stroke="#a5b4fc" strokeWidth="3.5" strokeLinecap="round" />
          <path d="M62 14 L62 28 L68 24 L74 28 L74 14 Z" fill="#818cf8" />
        </svg>
      </div>
    ),
    { width: taille, height: taille },
  );
}
