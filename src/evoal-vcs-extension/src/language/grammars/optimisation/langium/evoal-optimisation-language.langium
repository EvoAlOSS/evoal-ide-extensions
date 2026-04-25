grammar OptimisationLanguage
import '../../base/langium/types-types'
import '../../base/langium/evoal-base-language'
import 'optimisation-types'

entry OptimisationModelRule returns OptimisationModule:
    ModuleRule "{"
        (problem   = ProblemRule )?
        (algorithm = AlgorithmInstanceRule )?
    "}"  
;

fragment DocumentationRule:
  '[' (documentation+=InstanceLiteralRule  (',' documentation+=InstanceLiteralRule  )* )? ']'  
;

ProblemRule returns ProblemInstance:
    "specify" definition=[ClassDefinition:QualifiedName ] name=StringOrId  "{"
        'search' 'for' searchSpace += TypeDefinitionReferenceRule  (',' searchSpace += TypeDefinitionReferenceRule  )*
        'map' 'with' optimisationFunction = InstanceLiteralRule 
        'and' goals += OptimisationGoalRule  (',' goals += OptimisationGoalRule  )*
        ("document" DocumentationRule  '.' )?
    "}"  
;

OptimisationGoalRule returns OptimisationGoal:
    MaximiseGoalRule
    | MinimiseGoalRule
    | TargetGoalRule 
;

MaximiseGoalRule returns MaximiseGoal:
    'maximise' data = TypeDefinitionReferenceRule   
;

MinimiseGoalRule returns MinimiseGoal:
    'minimise' data = TypeDefinitionReferenceRule   
;

TargetGoalRule returns TargetGoal:
    'optimise' data = TypeDefinitionReferenceRule  'towards' value = LiteralRule   
;

AlgorithmInstanceRule returns AlgorithmInstance:
    'configure' definition=[ClassDefinition:QualifiedName ] 'for' problem=[ProblemInstance:QualifiedName ] '{'
        attributes+=AttributeRule *
        ('document' ':=' DocumentationRule  ';' )?
    '}'  
;
