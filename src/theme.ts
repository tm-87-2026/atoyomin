import { createTheme } from "@mantine/core";

export const theme = createTheme({
  colors: {
    brand: [
      "#edf7ef",
      "#d8eadb",
      "#b1d5b8",
      "#8ac094",
      "#63ab70",
      "#4b9c5d",
      "#368d4b",
      "#2b713c",
      "#20552d",
      "#15381e",
    ],
  },
  primaryColor: "brand",
  primaryShade: 6,
  autoContrast: true,
  luminanceThreshold: 0.179,
});
