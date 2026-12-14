const http = require("http");
const { exec } = require("child_process");
http.createServer((req, res) => {
  const name = new URL(req.url, "http://x").searchParams.get("name");
  exec("echo " + name, (e, out) => res.end(out)); // absichtliche Command Injection (Wegwerf-Beweis)
}).listen(8080);
