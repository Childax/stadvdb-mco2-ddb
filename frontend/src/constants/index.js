export const EMPTY_FORM = {
  service_date: "",
  service_type: "",
  origin_station: "",
  max_delay: "0",
  is_cancelled: "0",
};

export const ISOLATION_LEVELS = [
  "READ UNCOMMITTED",
  "READ COMMITTED",
  "REPEATABLE READ",
  "SERIALIZABLE",
];

export const DEFAULT_ISOLATION = "REPEATABLE READ";
