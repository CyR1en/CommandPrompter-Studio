import { createRoot } from "react-dom/client";
import { Tutorial } from "./components/Tutorial";
import "./studio.css";

export function openTutorial(trigger: HTMLButtonElement) {
  const root = createRoot(document.getElementById("tutorial-root")!);
  root.render(<Tutorial fromHome trigger={{ current: trigger }} close={() => root.unmount()} />);
}
