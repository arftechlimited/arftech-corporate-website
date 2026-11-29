import { createApp } from "./app.js";

const port = Number(process.env.PORT ?? 10000);
const app = createApp();

app.listen(port, "0.0.0.0", () => {
  console.log(`ARFTECH Command Centre API scaffold listening on ${port}`);
});
