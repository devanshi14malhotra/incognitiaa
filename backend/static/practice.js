const FAKES = [["Client budget", "Acme's budget is ₹50 lakh for Project Falcon. Write a polite email about it."], ["API key", "Why does this fail? api key sk-test1234567890abcdef"],
  ["Password", "The staging password is Winter#2027"], ["Card number", "Refund the card 4111 1111 1111 1111"], ["Contact details", "Reply to priya@acme.example or call +91 98765 43210"],
  ["Only an amount", "Is ₹40,000 a fair price for a logo?"], ["A false alarm", "What does secret: k8s-config mean in this file?"], ["Harmless text", "Write a Python loop that prints 1 to 10"]];
$("fakes").append(...FAKES.map(([name, text]) => el("div", { className: "fake" }, el("strong", {}, name), el("p", { className: "muted" }, text),
  el("button", { className: "btn light", ariaLabel: `Copy: ${name}`, onclick: async () => {
    try { await navigator.clipboard.writeText(text); $("copied").textContent = `Copied: ${name}. Now paste it into the message box.`; $("box").focus(); } catch { $("copied").textContent = "Copying was blocked. Select the text and copy it yourself."; }
  } }, "Copy"))));
$("send").onsubmit = (e) => {
  e.preventDefault();
  const text = $("box").value.trim();
  if (!text) return;
  $("messages").append(el("p", { className: "me" }, text), el("p", {}, "Practice reply: a real AI tool would now have the text above."));
  $("box").value = "";
};
async function receive(files) { // shows what a real site would have been given
  for (const f of files) {
    const text = f.type.startsWith("text/") ? (await f.text()).slice(0, 1500) : "(The original file. Its words are not shown here.)";
    $("messages").append(el("p", { className: "me" }, `File: ${f.name}\n\n${text}`), el("p", {}, "Practice reply: a real site would now have this file."));
  }
}
$("attach").onchange = async () => { await receive([...$("attach").files]); $("attach").value = ""; };
$("send").ondragover = (e) => { if (e.dataTransfer.types.includes("Files")) e.preventDefault(); };
$("send").ondrop = (e) => { if (e.dataTransfer.files.length) { e.preventDefault(); receive([...e.dataTransfer.files]); } };
const check = () => {
  const on = document.documentElement.dataset.incognitiaa;
  $("ext").textContent = on === "on" ? "✓ Extension is on" : on === "off" ? "⚠ Extension is switched off" : "⚠ Extension not found";
  $("ext").className = `pill ${on === "on" ? "good" : "medium"}`;
};
setTimeout(check, 600);
new MutationObserver(check).observe(document.documentElement, { attributes: true, attributeFilter: ["data-incognitiaa"] });
