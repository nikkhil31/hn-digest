import next from "eslint-config-next";
const config = [...next, { ignores: [".next/**", "design/**", "drizzle/**"] }];
export default config;
