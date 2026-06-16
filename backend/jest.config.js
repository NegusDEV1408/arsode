/** Configuration Jest — tests unitaires (src) + intégration (test). */
module.exports = {
  testEnvironment: 'node',
  roots: ['<rootDir>/src', '<rootDir>/test'],
  testRegex: '\\.(spec|e2e-spec)\\.ts$',
  moduleFileExtensions: ['ts', 'js', 'json'],
  transform: {
    '^.+\\.ts$': ['ts-jest', { isolatedModules: true }],
  },
  collectCoverageFrom: ['src/**/*.service.ts'],
  coverageDirectory: 'coverage',
  // Objectif du cahier des charges : ≥ 80 % sur les services.
  coverageThreshold: {
    global: { lines: 80, functions: 80, branches: 65, statements: 80 },
  },
};
