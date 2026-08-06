// Deploy em Vercel: altera o alvo padrão do Nitro (Cloudflare Workers → Vercel)
export default defineNitroConfig({
  preset: "vercel",
  output: {
    dir: ".vercel/output",
    publicDir: ".vercel/output/static",
  },
});
