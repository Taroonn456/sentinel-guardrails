import { Link, useRouter, type ErrorComponentProps } from "@tanstack/react-router";
import { Button } from "@/components/ui/button";

export function RouteError({ error, reset }: ErrorComponentProps) {
  const router = useRouter();
  console.error(error);
  return (
    <div className="glass rounded-2xl p-8 text-center">
      <h1 className="text-lg font-semibold">This page could not load its data</h1>
      <p className="mt-1 text-sm text-muted-foreground">Check your connection and try again.</p>
      <Button
        className="mt-4"
        onClick={() => {
          void router.invalidate();
          reset();
        }}
      >
        Try again
      </Button>
    </div>
  );
}

export function RouteNotFound() {
  return (
    <div className="glass rounded-2xl p-8 text-center">
      <h1 className="text-lg font-semibold">Nothing here</h1>
      <Link to="/dashboard" className="mt-2 inline-block text-sm text-primary hover:underline">
        Back to the dashboard
      </Link>
    </div>
  );
}
