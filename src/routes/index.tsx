import { createFileRoute } from "@tanstack/react-router";
import { Imbalanced } from "@/components/imbalanced";

export const Route = createFileRoute("/")({ component: Home });

function Home() {
  return <Imbalanced />;
}
