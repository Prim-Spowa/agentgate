// Extrait de karma.conf.js : les deux reporters dont AgentGate a besoin.
// npm i -D karma-junit-reporter karma-coverage
module.exports = function (config) {
  config.set({
    frameworks: ["jasmine"],
    plugins: [
      require("karma-jasmine"),
      require("karma-chrome-launcher"),
      require("karma-junit-reporter"),
      require("karma-coverage"),
    ],
    reporters: ["progress", "junit", "coverage"],
    // Produit reports/TESTS-<navigateur>.xml
    junitReporter: { outputDir: "reports", useBrowserName: true },
    // Produit coverage/lcov.info
    coverageReporter: {
      dir: require("path").join(__dirname, "coverage"),
      subdir: ".",
      reporters: [{ type: "lcovonly" }, { type: "text-summary" }],
    },
    browsers: ["ChromeHeadless"],
    restartOnFileChange: false,
  });
};
