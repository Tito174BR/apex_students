const content = document.querySelector("#content");
const openRadar = document.querySelector("#open-radar");
const status = document.querySelector("#status");

content.addEventListener("input", () => {
  openRadar.disabled = !content.value.trim();
  status.textContent = "";
});

openRadar.addEventListener("click", async () => {
  const topic = content.value.trim().replace(/\s+/g, " ").slice(0, 120);
  if (!topic) return;

  // shortcut: o MVP aponta para o frontend local, tornar a origem configurável antes da publicação.
  const radarUrl = new URL("http://localhost:5173/radar-do-futuro");
  radarUrl.searchParams.set("topic", topic);

  try {
    await chrome.tabs.create({ url: radarUrl.toString() });
  } catch {
    status.textContent = "Não foi possível abrir o Radar do Futuro.";
  }
});
