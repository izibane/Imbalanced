import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { Imbalanced } from "@/components/imbalanced";
import "../styles.css";

const root = document.getElementById("root");
if (!root) throw new Error("missing root");

createRoot(root).render(
  <StrictMode>
    <Imbalanced />
  </StrictMode>,
);
