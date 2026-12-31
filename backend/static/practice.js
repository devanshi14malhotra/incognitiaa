const FAKES = [["Client budget", "Acme's budget is ₹50 lakh for Project Falcon. Write a polite email about it."], ["API key", "Why does this fail? api key sk-test1234567890abcdef"],
  ["Password", "The staging password is Winter#2027"], ["Card number", "Refund the card 4111 1111 1111 1111"], ["Contact details", "Reply to priya@acme.example or call +91 98765 43210"],
  ["Only an amount", "Is ₹40,000 a fair price for a logo?"], ["Harmless text", "Write a Python loop that prints 1 to 10"]];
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
const check = () => {
  const on = document.documentElement.dataset.incognitiaa;
  $("ext").textContent = on === "on" ? "✓ Extension is on" : on === "off" ? "⚠ Extension is switched off" : "⚠ Extension not found";
  $("ext").className = `pill ${on === "on" ? "good" : "medium"}`;
};
setTimeout(check, 600);
new MutationObserver(check).observe(document.documentElement, { attributes: true, attributeFilter: ["data-incognitiaa"] });
