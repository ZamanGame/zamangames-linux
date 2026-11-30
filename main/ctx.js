// Shared mutable state for the main process. Every backend module imports this one object.
module.exports = { store: { settings: {}, meta: {} }, games: [], win: null };
