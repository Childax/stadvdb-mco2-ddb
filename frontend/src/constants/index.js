import { LayoutDashboard, Database, FileBarChart, Server } from "lucide-react";

export const NAV_ITEMS = [
  { id: "overview", label: "Overview", icon: LayoutDashboard },
  { id: "records", label: "Manage Records", icon: Database },
  { id: "reports", label: "Reports", icon: FileBarChart },
  { id: "system", label: "System Status", icon: Server },
];

export const NODES = [
  {
    key: "node1",
    label: "Node 1",
    role: "Central database",
    description: "Stores a complete copy of all train services.",
    color: "blue",
  },
  {
    key: "node2",
    label: "Node 2",
    role: "Fragment A",
    description: "Stores services dated before July 1, 2025.",
    color: "purple",
  },
  {
    key: "node3",
    label: "Node 3",
    role: "Fragment B",
    description: "Stores services dated July 1, 2025 onward.",
    color: "teal",
  },
];

export const ISOLATION_LEVELS = [
  "READ UNCOMMITTED",
  "READ COMMITTED",
  "REPEATABLE READ",
  "SERIALIZABLE",
];

export const EMPTY_FORM = {
  service_date: "",
  service_type: "",
  origin_station: "",
  max_delay: "0",
  is_cancelled: "0",
};
