import { useEffect } from "react";
import { useRouter } from "next/router";

export default function Index() {
  const router = useRouter();

  useEffect(() => {
    router.replace("/clients");
  }, [router]);

  return (
    <div style={{ display: "flex", alignItems: "center", justifyItems: "center", height: "100vh", fontFamily: "sans-serif" }}>
      <p style={{ margin: "auto", color: "#64748b" }}>Redirecting to clients dashboard...</p>
    </div>
  );
}
