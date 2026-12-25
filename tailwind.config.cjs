module.exports = {
  content: ["./index.html", "./app.js"],
  theme: {
    extend: {
      colors: { slate: Object.fromEntries([50,100,200,300,400,500,600,700,800,900].map(n => [n, "var(--slate-" + n + ")"])) },
    },
  },
};
