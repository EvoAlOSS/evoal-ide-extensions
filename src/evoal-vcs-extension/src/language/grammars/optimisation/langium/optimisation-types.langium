import '../../base/langium/evoal-base-language';

/**
 * An optimisation module.
 */
interface OptimisationModule extends Module {
    /**
     * The problem description of an optimisation problem.
     */
    problem: ProblemInstance

    /**
     * An algorithm configuration to solve a specific problem.
     */
    algorithm: AlgorithmInstance;
}

/**
 * An optimisation problem 
 */
interface ProblemInstance extends Instance {
    /**
     * Name of the problem. Will be used by algorithm instances to reference the problem.
     */
    name: string;

    /**
     * Definitions of the search space.
     */
    searchSpace: TypeDefinitionReference[];

    /**
     * Definition of the optimisation goals
     */
    goals: OptimisationGoal[]

    /**
     * The optimisation function to use.
     */
    optimisationFunction: Instance;

    /**
     * Configuration of aspects to document during optimisation.
     */
    documentation: Instance [];
}

/**
 * Base class for all optimisation goals.
 */
interface OptimisationGoal {
    /**
     * The data to optimise.
     */
    data: TypeDefinitionReference;
}

/**
 * A maximation goal.
 */
interface MaximiseGoal extends OptimisationGoal {
}

/**
 * A minimisation goal.
 */
interface MinimiseGoal extends OptimisationGoal {
}

/**
 * A target goal (that aims at reaching a specific value).
 */
interface TargetGoal extends OptimisationGoal {
    /**
     * The value to reach.
     */
    value: Literal;
}

/**
 * Specification of an optimisation algorithm to solve a problem.
 */
interface AlgorithmInstance extends Instance {
    /**
     * Reference of the problem to solve.
     */
    problem: @ProblemInstance

    /**
     * Configuration of aspects to document during optimisation.
     */
    documentation: Instance [];
}
