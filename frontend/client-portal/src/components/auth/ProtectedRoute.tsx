import type { ReactNode } from "react";
import { Navigate } from "react-router-dom";
import { LoadingState } from "@/components/ui/States";
import { useAuth } from "@/context/AuthContext";
export function ProtectedRoute({ children }: { children: ReactNode }) {
  const { user, isLoading } = useAuth();
  return isLoading ? (
    <LoadingState />
  ) : user ? (
    <>{children}</>
  ) : (
    <Navigate to="/login" replace />
  );
}
