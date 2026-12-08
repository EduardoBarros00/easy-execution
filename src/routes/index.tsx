import { createFileRoute } from "@tanstack/react-router";
import { AccessGateway } from "@/components/access-gateway";

// The public entry point uses the same guarded login as /login.
// No preliminary session lookup or redirect that can leave the page loading.
export const Route = createFileRoute("/")({
  component: () => <AccessGateway mode="admin" />,
});
