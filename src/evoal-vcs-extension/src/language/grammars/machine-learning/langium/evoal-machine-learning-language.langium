grammar MachineLearningLanguage
import '../../base/langium/evoal-base-language'
import '../../generator/langium/evoal-generator-language'
import '../../base/langium/types-types'
import 'mll-types'

entry MachineLearningModuleRule returns MachineLearningModule:
    (imports+=ImportRule )*
    
    "module" name=QualifiedName  "{"
        task=TaskDescriptionRule 
        validation=ValidationPipelineDefinitionRule
        preparation=PreparationPipelineDefinitionRule
        
        'specify' 'model' model=InstanceLiteralRule 
        
        ('specify' 'gof' gof=BodyRule  )?
        ('use' 'cases'
            (learningUseCase=LearningUseCaseRule  ';' )?
            (predictionUseCase=PredictionUseCaseRule  ';' )?
        'end' )?
    '}'  
;

TaskDescriptionRule returns TaskDescription:
    'specify' name='learning-task' '{'
        'input' 'features' inputs+=[DataDescription:QualifiedName ] ("," inputs+=[DataDescription:QualifiedName ] )*
        'output' 'features' outputs+=[DataDescription:QualifiedName ] ("," outputs+=[DataDescription:QualifiedName ] )*
        
        'learning' 'from' '[' trainingData+=STRING  (',' trainingData+=STRING  )* ']'
        ('testing' 'with' '[' testingData+=STRING  (',' testingData+=STRING  )* ']' )?
        'serialise' 'to' modelFile=STRING  ('and' gofFile=STRING  )?
    '}'  
;

ValidationPipelineDefinitionRule returns PipelineDefinition:
    {PipelineDefinition} 'specify' name='validation'  'steps' '[' steps+=StepRule * ']'  
;

PreparationPipelineDefinitionRule returns PipelineDefinition:
    {PipelineDefinition} 'specify' name='preparation'  'steps' '[' steps+=StepRule * ']'  
;

LearningUseCaseRule returns Block:
    {Block} 'specify' 'learning' 'begin' (statements+=StatementRule )* 'end'  
;

PredictionUseCaseRule returns PipelineDefinition:
    {PipelineDefinition} 'specify' name='predicting'  'begin' steps+=StepRule * 'end'  
;
