import tailwindcss from "@tailwindcss/vite";
export default {
  build: { assetsInlineLimit: 0 },
  plugins: [tailwindcss()],
  server: { proxy: { "/api": "http://127.0.0.1:8000" } },
};
