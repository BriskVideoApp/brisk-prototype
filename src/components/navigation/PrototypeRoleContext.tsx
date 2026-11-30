"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { usePrototypeScenario } from "@/components/prototype-scenarios/PrototypeScenarioContext";
import { useProductionStudioRole } from "@/components/prototype-state/PrototypeStateContext";

import { getAccessLevelRole, getDefaultAccessLevel, getPrototypePermissions, prototypeAccessLevels, type PrototypeAccessLevel, type PrototypeRole } from "@/data/prototype-permissions";
export type { PrototypeRole } from "@/data/prototype-permissions";

export type ProjectRolePreview = { projectId: string; workspaceId: string; clientId: string };

type PrototypeRoleContextValue = {
  selectedRole: PrototypeRole;
  selectedAccessLevel: PrototypeAccessLevel;
  canManageStudio: boolean;
  canManageClientAccount: boolean;
  setSelectedAccessLevel: (level: PrototypeAccessLevel) => void;
  hasLoadedRole: boolean;
  allPages: boolean;
  setSelectedRole: (role: PrototypeRole) => void;
  setAllPages: (allPages: boolean) => void;
  projectRolePreview: ProjectRolePreview | null;
  setProjectRolePreview: (project: ProjectRolePreview | null) => void;
};

const PrototypeRoleContext = createContext<PrototypeRoleContextValue | null>(null);
const selectedRoleStorageKey = "brisk-prototype-role-v1";
const selectedLevelStorageKey = "brisk-prototype-access-level-v1";
const studioLevelStorageKey = "brisk-prototype-studio-level-v1";
export const prototypeRoles: readonly PrototypeRole[] = [
  "Studio Staff",
  "Studio Freelancer",
  "Customer",
];
export const prototypeRoleLabels: Record<PrototypeRole, string> = {
  "Studio Staff": "Studio Staff",
  "Studio Freelancer": "Studio Freelancer",
  Customer: "Client",
};
// Compatibility only for legacy, non-portal demonstration fixtures.
export const prototypeCustomerSlug = "loom";

export function PrototypeRoleProvider({ children, production = false }: { children: React.ReactNode; production?: boolean }) {
  const { activeScenario, hasLoadedScenario } = usePrototypeScenario();
  const connectedRole = useProductionStudioRole();
  const [storedAccessLevel, setSelectedLevelState] = useState<PrototypeAccessLevel>("studio-admin");
  const selectedAccessLevel = production ? connectedRole ?? "studio-staff" : storedAccessLevel;
  const selectedRole = getAccessLevelRole(selectedAccessLevel);
  const [allPages, setAllPages] = useState(false);
  const [projectRolePreview, setProjectRolePreview] = useState<ProjectRolePreview | null>(null);

  const setSelectedAccessLevel = useCallback((level: PrototypeAccessLevel) => {
    if (production) return;
    window.sessionStorage.setItem(selectedLevelStorageKey, level);
    window.sessionStorage.setItem(selectedRoleStorageKey, getAccessLevelRole(level));
    if (getAccessLevelRole(level) === "Studio Staff") window.sessionStorage.setItem(studioLevelStorageKey, level);
    setSelectedLevelState(level);
  }, [production]);

  const setSelectedRole = useCallback((role: PrototypeRole) => {
    // Returning from a Client preview must not elevate ordinary Studio Staff.
    const lastStudioLevel = window.sessionStorage.getItem(studioLevelStorageKey);
    const level = getAccessLevelRole(selectedAccessLevel) === role ? selectedAccessLevel
      : role === "Studio Staff" ? lastStudioLevel === "studio-admin" ? "studio-admin" : "studio-staff"
      : getDefaultAccessLevel(role);
    setSelectedAccessLevel(level);
  }, [selectedAccessLevel, setSelectedAccessLevel]);

  useEffect(() => {
    if (production || !hasLoadedScenario) return;
    const storedLevel = window.sessionStorage.getItem(selectedLevelStorageKey);
    const storedRole = window.sessionStorage.getItem(selectedRoleStorageKey);
    const role = prototypeRoles.find((candidate) => candidate === storedRole) ?? activeScenario?.accessRole ?? "Studio Staff";
    const defaultLevel = activeScenario?.personaId === "producer" && role === "Studio Staff"
      ? "studio-staff" : getDefaultAccessLevel(role);
    const level = prototypeAccessLevels.find((candidate) => candidate === storedLevel) ?? defaultLevel;
    if (getAccessLevelRole(level) === "Studio Staff") window.sessionStorage.setItem(studioLevelStorageKey, level);
    setSelectedLevelState(level);
    setAllPages(false);
    setProjectRolePreview(null);
  }, [activeScenario, hasLoadedScenario, production]);

  const value = useMemo(
    () => ({
      selectedRole,
      selectedAccessLevel,
      ...getPrototypePermissions(selectedAccessLevel),
      setSelectedAccessLevel,
      hasLoadedRole: hasLoadedScenario,
      allPages,
      setSelectedRole,
      setAllPages,
      projectRolePreview,
      setProjectRolePreview,
    }),
    [allPages, hasLoadedScenario, selectedRole, selectedAccessLevel, setSelectedAccessLevel, setSelectedRole, projectRolePreview],
  );

  return (
    <PrototypeRoleContext.Provider value={value}>
      {children}
    </PrototypeRoleContext.Provider>
  );
}

export function usePrototypeRole() {
  const context = useContext(PrototypeRoleContext);

  if (!context) {
    throw new Error("usePrototypeRole must be used within PrototypeRoleProvider");
  }

  return context;
}
