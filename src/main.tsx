import { createRoot } from "react-dom/client";
import "@fontsource-variable/geist/index.css";
import "@fontsource-variable/geist-mono/index.css";
import App from "./App";
import "./studio.css";

const element = document.getElementById("root");
if (element) createRoot(element).render(<App />);
