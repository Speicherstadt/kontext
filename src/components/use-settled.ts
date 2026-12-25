/** Der Wert, sobald er sich eine Weile nicht geändert hat: Nicht jeder Buchstabe fragt den Server. */
import { useEffect, useState } from "react";

export const useSettled = <T>(value: T, ms: number): T => {
  const [settled, setSettled] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setSettled(value), ms);
    return () => clearTimeout(timer);
  }, [value, ms]);
  return settled;
};
