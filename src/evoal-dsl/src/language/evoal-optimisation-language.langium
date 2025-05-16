grammar OptimisationLanguage
import 'evoal-base-language'
import 'model-types'

entry OptimisationModelRule returns OptimisationModule:
    (imports+=ImportRule )* "module" name=QualifiedName  "{" (problem=ProblemRule )? (algorithm=AlgorithmInstanceRule )? "}"  
;

ProblemRule returns ProblemInstance:
    "specify" definition=[TypeDefinition:QualifiedName ] name=StringOrId  "{" attributes+=AttributeRule * ("documenting" ":=" documentation=ArrayRule  ';' )? "}"  
;

AlgorithmInstanceRule returns AlgorithmInstance:
    "configure" definition=[TypeDefinition:QualifiedName ] "for" problem=[ProblemInstance:QualifiedName ] "{" attributes+=AttributeRule * ("documenting" ":=" documentation=ArrayRule  ';' )? "}"  
;