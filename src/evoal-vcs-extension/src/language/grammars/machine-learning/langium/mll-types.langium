import '../../base/langium/generator-types'

/**
 * A machine learning module.
 */
interface MachineLearningModule extends Module {
	/**
	 * Description of the learning task.
	 */
	task: TaskDescription;

	/**
	 * Steps to undertake for data validation.
	 */
	validation: PipelineDefinition;

	/**
	 * Steps to undertake for data preparation.
	 */
	preparation: PipelineDefinition;

	/**
	 * Description of the model to learn.
	 */
	model: Instance

	/**
	 * Specification of goodness-of-fit measures to calculate.
	 */
	gof?: Block

	/**
	 * Description of the learning use-case.
	 */
	learningUseCase?: Block

	/**
	 * Description of the prediction use-case.
	 */
	predictionUseCase: PipelineDefinition
}

/**
 * The learning task description
 */
interface TaskDescription extends NamedVariable {
	/**
	 * The input features.
	 */
	inputs: @DataDescription[]

	/**
	 * The output features.
	 */
	outputs: @DataDescription[]

	/**
	 * List of files containing training data.
	 */
	trainingData: string[]

	/**
	 * List of files containing additional testing data.
	 */
	testingData: string[]

	/**
	 * The model file to store to.
	 */
	modelFile: string

	/**
	 * An optional file for storing GoF value (if it cannot be stored in the model file).
	 */
	gofFile?: string
}

