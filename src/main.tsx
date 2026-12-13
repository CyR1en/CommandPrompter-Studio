import { createRoot } from "react-dom/client";
import "@fontsource-variable/geist/index.css";
import "@fontsource-variable/geist-mono/index.css";
import App from "./App";
import { PackProvider } from "./pack/PackContext";
import { takeInvitation } from "./live/connection";
import "./studio.css";

const element = document.getElementById("root");
const invitation = takeInvitation();
if (element)
  createRoot(element).render(
    <PackProvider>
      <App invitation={invitation} />
    </PackProvider>,
  );
