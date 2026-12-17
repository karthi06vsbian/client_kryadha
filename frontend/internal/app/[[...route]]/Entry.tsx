"use client";

import dynamic from "next/dynamic";
import { Login } from "../../components/Login";

const Portal = dynamic(() => import("./Portal"), {
  loading: () => <div className="skeleton" />,
});

export default function Entry({ guest }: { guest: boolean }) {
  return guest ? <Login /> : <Portal />;
}
