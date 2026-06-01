"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";

export default function WebmailPage() {
  const router = useRouter();

  useEffect(() => {
    router.replace("/webmail/inbox");
  }, [router]);

  return null;
}
