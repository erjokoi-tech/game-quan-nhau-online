import tailwind from "bun-plugin-tailwind";

export async function buildClient(): Promise<void> {
  const result = await Bun.build({
    entrypoints: ["./client/index.html"],
    outdir: "./client/dist",
    target: "browser",
    minify: true,
    sourcemap: "linked",
    define: {
      "process.env.NODE_ENV": JSON.stringify("production"),
    },
    plugins: [tailwind],
  });

  if (!result.success) {
    for (const log of result.logs) {
      console.error(log);
    }
    throw new Error("Client build failed");
  }

  console.log(`Built ${result.outputs.length} client asset(s) to client/dist`);
}
